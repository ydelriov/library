// Fila de libro on the phone: the swipe driven through its pan handlers (PanResponder's config is
// captured): past half the action opens and works, a short drag closes, a vertical drag stays with
// the list, and one row is open at a time.
import { act } from 'react';
import { PanResponder, type PanResponderCallbacks, type PanResponderGestureState } from 'react-native';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { BookRow, BookRowList } from '../BookRow';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer | null = null;
let configs: PanResponderCallbacks[] = [];
const onPress = jest.fn();
const onOpen = jest.fn();

const EVENT = {} as never;

function gesture(dx: number, dy = 0, vx = 0): PanResponderGestureState {
  return { dx, dy, vx, vy: 0, moveX: 0, moveY: 0, x0: 0, y0: 0, dx0: 0, numberActiveTouches: 1, stateID: 1 } as never;
}

function row(title: string, onAction = onPress) {
  return (
    <BookRow
      key={title}
      title={title}
      meta="Laura Restrepo · 2004"
      author="Laura Restrepo"
      coverUrl={null}
      language={null}
      status="own"
      statusLabel="Tengo"
      accessibilityLabel={`${title}, de Laura Restrepo, Estado: Tengo`}
      action={{ label: 'Cambiar Estado', buttonLabel: `Cambiar Estado de ${title}`, onPress: onAction }}
      onPress={() => onOpen(title)}
    />
  );
}

async function render(titles: string[]) {
  await act(async () => {
    renderer = create(<BookRowList label="Tus libros">{titles.map((title) => row(title))}</BookRowList>);
  });
}

/** The layer behind each row, in order: hidden from screen readers while the row is closed. */
function behind(): ReactTestInstance[] {
  return renderer!.root.findAll(
    (node) =>
      typeof node.type === 'string' &&
      typeof node.props.importantForAccessibility === 'string' &&
      node.findAll((child) => child.props.testID === 'book-row-swipe-action').length > 0,
  );
}

const isOpen = (index: number) => behind()[index].props.accessibilityElementsHidden === false;

async function drag(index: number, dx: number, vx = 0) {
  const config = configs[index];
  await act(async () => {
    config.onPanResponderMove?.(EVENT, gesture(dx));
    config.onPanResponderRelease?.(EVENT, gesture(dx, 0, vx));
  });
}

beforeEach(() => {
  configs = [];
  onPress.mockClear();
  onOpen.mockClear();
  const original = PanResponder.create;
  jest.spyOn(PanResponder, 'create').mockImplementation((config) => {
    configs.push(config);
    return original(config);
  });
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
  jest.restoreAllMocks();
});

it('claims a horizontal drag but leaves a vertical one to the list', async () => {
  await render(['Delirio']);
  expect(configs[0].onMoveShouldSetPanResponder?.(EVENT, gesture(-30, 2))).toBe(true);
  expect(configs[0].onMoveShouldSetPanResponder?.(EVENT, gesture(2, 30))).toBe(false);
  expect(configs[0].onMoveShouldSetPanResponder?.(EVENT, gesture(-20, 25))).toBe(false);
  // Closed and barely moved: the list may take the gesture back.
  expect(configs[0].onPanResponderTerminationRequest?.(EVENT, gesture(0))).toBe(true);
});

it('opens past half its width; the revealed action works and closes the row', async () => {
  await render(['Delirio']);
  expect(isOpen(0)).toBe(false);
  await drag(0, -100);
  expect(isOpen(0)).toBe(true);
  expect(configs[0].onPanResponderTerminationRequest?.(EVENT, gesture(0))).toBe(false);
  const action = renderer!.root.findAll(
    (node) => node.props.testID === 'book-row-swipe-action' && typeof node.props.onPress === 'function',
  )[0];
  await act(async () => action.props.onPress());
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(isOpen(0)).toBe(false);
});

it('a short drag springs back closed; a quick fling opens', async () => {
  await render(['Delirio']);
  await drag(0, -30);
  expect(isOpen(0)).toBe(false);
  await drag(0, -30, -1);
  expect(isOpen(0)).toBe(true);
  // Dragging right past half closes it again.
  await drag(0, 100);
  expect(isOpen(0)).toBe(false);
});

it('keeps one row open at a time', async () => {
  await render(['Delirio', 'La perra']);
  await drag(0, -100);
  expect(isOpen(0)).toBe(true);
  await drag(1, -100);
  expect(isOpen(1)).toBe(true);
  expect(isOpen(0)).toBe(false);
});

it('a tap opens the Ficha; on a row swiped open it only closes the row (Historia 2.8)', async () => {
  await render(['Delirio']);
  const tap = () =>
    renderer!.root.findAll((node) => node.props.testID === 'book-row-open' && typeof node.props.onPress === 'function')[0];
  await act(async () => tap().props.onPress());
  expect(onOpen).toHaveBeenCalledWith('Delirio');
  await drag(0, -100);
  expect(isOpen(0)).toBe(true);
  await act(async () => tap().props.onPress());
  expect(isOpen(0)).toBe(false);
  expect(onOpen).toHaveBeenCalledTimes(1);
  // The screen reader's activation does the same: closes an open row first.
  const frame = () =>
    renderer!.root.findAll((node) => node.props.testID === 'book-row' && typeof node.props.onAccessibilityAction === 'function')[0];
  await drag(0, -100);
  await act(async () => frame().props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
  expect(isOpen(0)).toBe(false);
  expect(onOpen).toHaveBeenCalledTimes(1);
  await act(async () => frame().props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
  expect(onOpen).toHaveBeenCalledTimes(2);
  expect(onPress).not.toHaveBeenCalled();
});
