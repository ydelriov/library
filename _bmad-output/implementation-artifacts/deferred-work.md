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
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-iniciar-sesion-con-google.md`
  summary: Pruebas de componente para SignInScreen (silencio al cancelar, reintentar solo en red/desconocido, botón deshabilitado sin configuración) y para el guard de rutas de app/_layout.tsx.
  evidence: El repo no tiene aún @testing-library/react-native; solo la lógica de src/data y src/domain tiene pruebas.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-iniciar-sesion-con-google.md`
  summary: Prueba unitaria de toIosUrlScheme y del filtro del plugin de Google en app.config.ts, y aviso en build si falta EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID en un perfil iOS.
  evidence: Hoy solo se verifica a mano con npx expo config; un error se vería recién al fallar el inicio de sesión en iOS.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-iniciar-sesion-con-google.md`
  summary: Registrar la causa de auth_unknown (console.warn en desarrollo o evento de PostHog sin PII) para diagnosticar fallas de configuración.
  evidence: SignInScreen descarta AppError.cause; durante la configuración real no habrá forma de saber por qué falló.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-iniciar-sesion-con-google.md`
  summary: Al reinstalar en iOS, el Keychain conserva la sesión anterior; decidir si se limpia en el primer arranque.
  evidence: secure-store en iOS sobrevive a la desinstalación; el Lector entraría sin iniciar sesión tras reinstalar.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-iniciar-sesion-con-google.md`
  summary: Revisar antes de producción la opción "Skip nonce checks" de Supabase para Google y documentar su efecto.
  evidence: docs/setup-google-supabase.md la recomienda para iOS nativo; reduce la protección contra reutilización de tokens.
