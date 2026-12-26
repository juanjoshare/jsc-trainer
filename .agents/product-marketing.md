# Product Marketing Context — JSCTrainer

**Document version:** v2
**Last updated:** 2026-12-26

## Product Overview
**One-liner:** Diseña, reutiliza y ejecuta rutinas por intervalos con precisión profesional — para entrenar tu cuerpo, dominar tu instrumento o guiar sesiones de respiración y enfoque, sin anuncios durante tu sesión.
**What it does:** JSCTrainer es una aplicación PWA y Android nativa para crear, programar y ejecutar rutinas por intervalos con secciones anidadas, plantillas reutilizables enlazadas en cascada y herramientas en vivo por intervalo (metrónomo Web Audio, tablaturas Guitar Pro/MusicXML con `alphaTab`, respiración guiada, guía de tempo, señales de reacción y contador de repeticiones).
**Product category:** App de entrenamiento y práctica por intervalos (Fitness, Música/Instrumento, Movilidad y Enfoque).
**Product type:** B2C Web PWA + Android App (Capacitor), local-first con sincronización en nube mediante cuenta de Google.
**Business model:** Gratuito financiado por publicidad respetuosa (AdSense en web / AdMob en Android) estrictamente fuera de las sesiones activas y editores.

## Target Audience
**Primary use cases:**
1. **Entrenamiento físico estructurado (HIIT, Tabata, Boxeo, Fuerza, Calistenia):** atletas y usuarios que necesitan bloques repetitivos con voz, sonidos y tiempos precisos sin tocar la pantalla.
2. **Práctica musical estructurada (Guitarra, Bajo, Batería, Piano):** músicos que quieren bloques cronometrados con metrónomo ajustable en vivo, tablaturas `alphaTab` offline o enlaces externos (Songsterr/YouTube) en PiP/WebView y seguimiento real de progresión de BPM.
3. **Movilidad, respiración y enfoque:** personas que siguen rutinas guiadas de estiramiento, respiración 4-7-8 / cuadrada o bloques de estudio con avisos periódicos.

**Jobs to be done:**
- Cuando me siento a practicar guitarra/instrumento, quiero bloques cronometrados con metrónomo, tablatura y enlaces en un solo sitio para aprovechar cada minuto y ver cómo sube mi velocidad (BPM).
- Cuando entreno con circuitos o bloques complejos, quiero que la app me guíe por voz, tempo y avisos sin interrupciones para mantener la intensidad y la constancia.
- Cuando necesito 5–15 minutos de movilidad, respiración o foco, quiero pulsar un botón y seguir una guía clara sin configurar nada.

## Problems & Pain Points
**Core problem:** Las apps de intervalos genéricas solo ofrecen un cronómetro básico de Tabata; los músicos y atletas avanzados acaban haciendo malabares entre cronómetro, metrónomo aparte, pestañas de tablaturas/vídeos y notas sueltas.
**Why alternatives fall short:**
- Apps de Tabata genéricas: no tienen plantillas enlazadas, ni metrónomo por intervalo, ni visor de tablaturas, ni soporte limpio para webs externas durante el temporizador.
- Apps de música (Guitar Pro / Songsterr): no estructuran una sesión completa por bloques con calentamiento, descansos, agenda semanal y seguimiento de rachas.
- Soluciones caseras (reloj + YouTube + papel): alta fricción diaria, no miden constancia ni progresión real de BPM/repeticiones.

## Competitive Landscape
- **Direct:** Seconds Pro, Tabata Timer, Interval Timer — enfocados únicamente en temporizadores fitness simples, sin herramientas musicales ni plantillas vivas en cascada.
- **Secondary:** JustinGuitar Practice Assistant, Guitar Pro, Metronome Beats — útiles para práctica musical aislada, pero sin estructura multi-disciplina ni rutinas de entrenamiento completas.
- **Indirect:** Cronómetro del móvil + pestañas de navegador + no-consumo (improvisar sin estructura).

## Differentiation
**Key differentiators:**
1. **Plantillas de sección vivas en cascada:** edita un bloque una vez y propaga los cambios automáticamente a todas las rutinas vinculadas.
2. **7 herramientas integradas por intervalo:** Metrónomo Web Audio (con ajuste en vivo y guardado de BPM), Tablatura/Partitura `alphaTab` offline (Guitar Pro / MusicXML / AlphaTex), Breathing Pacer, Tempo Pacer, Periodic Cues, Reaction Cues y Rep Counter.
3. **Integración de medios externos sin perder el reloj:** Mini-Timer PiP en navegador y WebView nativo en Android con controles en vivo para Songsterr, YouTube o PDFs.
4. **Progresión real por rutina y flexibilidad de flujo:** pantalla de victoria Peak-End con guardado de BPM en 1 clic, gráfica de evolución de BPM/repeticiones, **avance confirmado con registro de tiempo extra (Overtime)** para no cortar el flow y **Cronómetro Libre por Actividad** integrado en las mismas rachas y estadísticas.
5. **0 anuncios durante sesiones activas:** experiencia limpia e inmersiva durante el entrenamiento, el cronómetro libre y la creación de rutinas.

## Brand Values
**1. Tu sesión es sagrada.**
Nunca interrumpimos una rutina en curso ni la edición con anuncios ni popups intrusivos.
*Costs us:* Menor inventario de impresiones publicitarias (bloqueamos banners e intersticiales en `/playback`, `/create`, `/edit` y `/templates`).

**2. Edita una vez, mejora todas tus rutinas.**
Si perfeccionas un calentamiento o ejercicio en una plantilla, todas las rutinas vinculadas se benefician sin rehacer trabajo.
*Costs us:* Mayor complejidad de sincronización y resolución de cascadas en el motor local-first.

**3. Tus datos son tuyos, incluso sin conexión.**
Funciona offline-first y puedes exportar todo tu historial y rutinas en JSON/CSV cuando quieras.
*Costs us:* Arquitectura local-first completa con exportación abierta y sin bloqueo de salida.

**Where each one is enforced:**
1. `client/src/services/adsPolicy.js` (`BLOCKED_AD_PREFIXES` y `canTriggerInterstitial`).
2. `client/src/utils/templateLinking.js` (`propagateTemplateCascade`).
3. `client/src/api.js` (almacenamiento local-first + sync) y `client/src/pages/Privacy.jsx`.

## Brand Voice
| Attribute | Means | Doesn't mean | Example line |
|-----------|-------|--------------|--------------|
| Preciso | Directo, técnico solo cuando ayuda, orientado a resultados medibles | Jerga críptica o fría | "Guarda estos BPM en tu rutina para empezar directamente ahí la próxima vez." |
| Cercano y disciplinado | Motiva por progreso real (rachas, récords de BPM, constancia) | Frases motivacionales vacías | "Cada sesión completada suma constancia a tu ritmo." |
| Respetuoso | Transparente con privacidad y publicidad fuera de sesión | Presión o patrones oscuros | "Cero anuncios durante tu sesión activa." |

**Terms we own:** JSCTrainer, Plantillas enlazadas, Herramientas de intervalo, Progresión de BPM.
**Never use (and why):** "Routine Trainer" (nombre antiguo que fragmentaba la marca).

## Goals
**Business goal:** Maximizar activación, retención D7/D30 y visitas recurrentes orgánicas para sostener monetización por anuncios respetuosos (AdSense/AdMob) sin degradar la experiencia durante las sesiones.
**Conversion action:** Iniciar sesión con Google → elegir enfoque → completar primera rutina → guardar/personalizar rutina propia y volver semanalmente.

## Learnings
| Date | Learning | Evidence | Applies to | Status |
|------|----------|----------|------------|--------|
| 2026-12-24 | Mantener el acceso protegido con Google Sign-In por decisión de producto; optimizar el valor mostrado en la pantalla de acceso en vez de eliminarlo. | Decisión directa del propietario del producto. | Onboarding, LoginPage | active |
| 2026-12-24 | Posicionamiento dual oficial (Fitness + Música/Guitarra + Movilidad/Enfoque) bajo la marca unificada JSCTrainer. | Decisión directa del propietario del producto. | Home, Library, Copy, Marketing | active |

## Changelog
- v2 (2026-12-26) — Added Confirm-to-Advance with real overtime tracking and Free Activity Stopwatch as core differentiators lowering daily habit friction.
- v1 (2026-12-24) — Initial product marketing context establishing unified JSCTrainer brand, dual Fitness + Music/Practice + Mobility/Focus positioning, verifiable brand values, and ad-supported retention strategy.
