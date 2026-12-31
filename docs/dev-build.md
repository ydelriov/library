# Development build: cuándo hay que recompilarlo

Readi se usa solo con un development build (Expo Go no está soportado). El build lleva dentro los
módulos nativos de la app: cuando se agrega uno, el build instalado en el teléfono **no** lo tiene y
la app falla al abrir la pantalla que lo usa. Hay que generar e instalar un build nuevo.

## Módulos nativos agregados en la Épica 2

| Historia | Módulos | Para qué |
|----------|---------|----------|
| 2.9 Crear un Libro a mano | `expo-image-picker`, `expo-image-manipulator` | Foto de la portada (cámara o galería) y compresión a JPEG |
| 2.10 Escanear el ISBN con la cámara | `expo-camera`, `expo-haptics` | Escáner de códigos EAN-13 y vibración breve al leer |

Además, `app.json` cambió los textos de permisos (cámara en español, sin micrófono): también
entran solo con un build nuevo.

## Cómo recompilar

```bash
npm install
npx expo run:ios                                  # simulador o iPhone conectado
npx expo run:android                              # emulador o Android conectado
# o en la nube:
eas build --profile development --platform ios
eas build --profile development --platform android
```

Después, `npx expo start` sirve el JavaScript al build nuevo como siempre.

## Probar el Escáner (Historia 2.10)

El Escáner no se puede probar en el simulador de iOS (no tiene cámara) ni en la web (no existe
ahí). En un teléfono real con el build nuevo:

1. Toca Agregar: se abre el Escáner y, la primera vez, el diálogo de permiso con el texto en español.
2. Apunta a la contraportada de un libro: vibra, busca el ISBN y abre el resultado con Estado y «Guardar».
3. Prueba un código que no sea ISBN (un producto): «Ese código no es un ISBN.» y sigue escaneando.
4. Un libro que ya está en tu Biblioteca: Toast «Ya está en tu Biblioteca» y abre su Ficha.
5. En modo avión: aviso «Sin conexión» y «Crearlo a mano» con el ISBN.
6. Niega el permiso: explicación, «Abrir ajustes» (o «Permitir cámara» en Android si se puede volver a pedir) y «Escribir ISBN».
7. «Linterna» enciende y apaga la luz; se apaga sola al abrir el resultado.
