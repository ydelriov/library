# library
App móvil (iPhone y Android) hecha con Expo SDK 58, Expo Router y TypeScript.

## Cómo correr la app

La app se usa solo con un **development build** (Expo Go no está soportado).

Requisitos en el Mac: Node 22, Xcode (para iOS) y Android Studio con un emulador (para Android).

```bash
npm install                 # instala dependencias
cp .env.example .env.local  # completa los valores cuando existan (no se sube a git)

npx expo run:ios            # compila e instala el development build en el simulador de iOS
npx expo run:android        # compila e instala el development build en el emulador de Android
npx expo start              # solo el servidor de desarrollo, con un development build ya instalado
```

Para agregar dependencias usa siempre `npx expo install <paquete>` (elige la versión compatible con el SDK).

Si una historia agrega un módulo nativo (p. ej. `expo-camera` en la 2.10), hay que recompilar el development build: ver [`docs/dev-build.md`](docs/dev-build.md).

### Verificación

```bash
npm run lint        # ESLint, incluida la regla de límites entre capas
npm test            # pruebas con Jest
npm run typecheck   # TypeScript sin emitir archivos
npx expo install --check   # dependencias alineadas con el SDK 58
```

### Builds en la nube (EAS)

`eas.json` define los perfiles `development` (development build, distribución interna), `preview` (interna; APK en Android) y `production`. Requieren vincular el proyecto con `npx eas-cli@latest init` la primera vez.

### Estructura

- `app/` — rutas (Expo Router); compone las features.
- `src/features/*` — una carpeta por funcionalidad; una feature no importa de otra.
- `src/ui` — componentes compartidos.
- `src/data/{db,repositories,hooks,sync,supabase,analytics}` — acceso a datos.
- `src/domain` — reglas puras en TypeScript (sin React, Expo ni Supabase).
- `src/i18n` — textos; `es-CO` por defecto.
- `supabase/{migrations,functions,tests}` — backend.
