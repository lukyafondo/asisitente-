# Asistente

App para ordenar la semana de trabajo: metas UGC, marca personal, productor, tareas sueltas, reuniones y dinero esperado. Funciona en el celular como app instalada (PWA), es gratis y no usa servidores: los datos quedan en el teléfono.

## Qué hace

- **Hoy**: lo que te toca hacer hoy para cumplir las metas, con cuánto generás. Sumás lo que vas haciendo con `+`, y con *Cronometrar* aprende cuánto tardás de verdad.
- **Semana**: reparte metas y tareas por día según prioridad, tiempo y horas disponibles. Avisa si no te alcanzan las horas. *Reorganizar desde hoy* reparte lo que te quedó pendiente.
- **Cargar**: tareas de la semana (prioridad, tiempo mínimo, cantidad, pago, fecha límite) y reuniones con aviso por Google Calendar.
- **Metas**: marcas UGC (videos por semana, pago mínimo + variable), marca personal, seguidores (Instagram + TikTok), productor y dinero de la semana.
- **Guiones**: lee tu tablero de Trello y separa los guiones en Seguidores / Viralidad / Autoridad / UGC (por etiqueta, o por palabras clave si no tienen).

## Desarrollo

Sin dependencias ni compilación.

```bash
npm start   # sirve la app en http://localhost:8080
npm test    # pruebas del planificador
```
