# Trabajo diferido

- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-crear-el-proyecto-base-de-la-app.md`
  summary: Verificar que toda clave de i18n usada en pantallas exista en es-CO (tipar las claves con CustomTypeOptions o una prueba compartida).
  evidence: app/index.tsx arma la clave del saludo desde GreetingPeriod; un renombre en es-CO.json mostraría la clave cruda y ninguna prueba ni typecheck lo detecta.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-crear-el-proyecto-base-de-la-app.md`
  summary: Podar dependencias de la plantilla que la app no usa (@expo/ui, expo-glass-effect, expo-symbols, expo-device, expo-image, expo-web-browser, react-native-web, react-dom) y el bloque web de app.json.
  evidence: ningún archivo las importa; agrandan los builds nativos. Hay que confirmar cuáles exige expo-router antes de quitarlas.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-crear-el-proyecto-base-de-la-app.md`
  summary: Reemplazar ícono, splash y colores de la plantilla por la marca "Biblioteca" (incluido splash oscuro).
  evidence: app.json conserva los recursos y colores de Expo; el nombre de la app sigue siendo de trabajo.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-crear-el-proyecto-base-de-la-app.md`
  summary: Documentar en el README que los builds en la nube de EAS no leen .env.local y que las variables EXPO_PUBLIC_* se crean con eas env:create por entorno.
  evidence: eas.json usa "environment" por perfil; sin esas variables, los builds de EAS tendrían claves vacías. Aplica desde la Historia 1.2, cuando existan claves.
