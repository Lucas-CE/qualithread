// Spanish text of the example project. content.en.ts holds the same project in English: same order, same coding.

import type { DemoContent } from './content.ts'

export const contentEs: DemoContent = {
  description: 'Entrevistas ficticias a profesores de enseñanza básica y media, un informe en PDF y una imagen, para mostrar la aplicación.',
  codebook: [
    ['Carga laboral', [
      ['Tiempo no lectivo insuficiente', 'Horas para planificar, corregir y atender apoderados que no alcanzan dentro de la jornada.'],
      ['Trabajo en casa', 'Tareas del colegio que se hacen de noche o los fines de semana.'],
      ['Burocracia', 'Registros, planillas, informes y plataformas que no tienen que ver con enseñar.'],
    ]],
    ['Bienestar', [
      ['Estrés', 'Tensión o presión que el entrevistado nombra como tal.'],
      ['Agotamiento emocional', 'Cansancio que no se pasa con descanso; sensación de no dar más.'],
      ['Autocuidado', 'Lo que hace la persona para protegerse: límites, deporte, terapia, desconectarse.'],
    ]],
    ['Relaciones', [
      ['Apoyo entre colegas', 'Ayuda, contención o trabajo conjunto con otros profesores.'],
      ['Liderazgo directivo', 'Cómo el equipo directivo apoya, exige o se desentiende.'],
      ['Relación con familias', 'Contacto con apoderados: colaboración, reclamos, expectativas.'],
    ]],
    ['Sentido del trabajo', [
      ['Vocación', 'Razones para seguir: los estudiantes, el aprendizaje, el impacto.'],
      ['Intención de abandonar', 'Ideas o planes de dejar la docencia o el colegio.'],
    ]],
  ],
  variables: ['Dependencia', 'Zona', 'Experiencia', 'Género'],
  interviews: [
    {
      name: 'Entrevista 01 — Carolina, Lenguaje',
      vars: { Dependencia: 'Municipal', Zona: 'Urbana', Experiencia: '16 años o más', Género: 'Mujer' },
      text: `P: Para empezar, ¿cómo es una semana normal para ti?

  R: Una semana normal parte el domingo en la tarde, la verdad. Me siento a planificar porque durante la semana no hay ni un minuto. Tengo cuarenta y dos horas de contrato y treinta y ocho son de aula, entonces lo que queda no alcanza ni para corregir las pruebas de un curso.

  P: ¿Y qué haces con las correcciones?

  R: Me las llevo a la casa. Corrijo en la noche, después de acostar a mis hijos. Mi marido ya ni me pregunta, sabe que el escritorio del living es mío hasta las doce. Hay semanas en que corrijo ciento veinte pruebas, y eso no lo ve nadie.

  P: ¿Cómo te sientes con eso?

  R: Cansada. Pero es un cansancio raro, porque no se pasa con dormir. Llego al viernes y siento que no me queda nada adentro, que estoy vacía. El año pasado tuve licencia médica dos meses por estrés y cuando volví todo seguía igual.

  P: ¿Qué te ayudó en ese período?

  R: Mis colegas del departamento. La Paula me cubrió los cursos sin que nadie se lo pidiera y me mandaba mensajes todas las semanas. En la sala de profesores nos contenemos harto, nos reímos de lo que nos pasa. Eso me ha salvado más que cualquier taller de bienestar.

  P: ¿Y el equipo directivo?

  R: El director es buena persona, pero vive pidiendo cosas. Planillas, evidencias, el libro de clases digital, los informes para la superintendencia. Cada semana llega un formulario nuevo. Yo entiendo que a él también lo presionan, pero al final la que llena todo soy yo.

  P: ¿Has pensado en dejar el colegio?

  R: Sí, este año lo pensé en serio. Miré ofertas en otras cosas, en editoriales. No lo hice porque cuando un niño que no leía en marzo te lee un cuento completo en octubre, eso no lo cambio por nada. Pero no sé cuánto más aguanto así.`,
      quotes: [
        ['Me siento a planificar porque durante la semana no hay ni un minuto. Tengo cuarenta y dos horas de contrato y treinta y ocho son de aula, entonces lo que queda no alcanza ni para corregir las pruebas de un curso.', ['Tiempo no lectivo insuficiente', 'Trabajo en casa']],
        ['Me las llevo a la casa. Corrijo en la noche, después de acostar a mis hijos.', ['Trabajo en casa']],
        ['Pero es un cansancio raro, porque no se pasa con dormir. Llego al viernes y siento que no me queda nada adentro, que estoy vacía.', ['Agotamiento emocional']],
        ['El año pasado tuve licencia médica dos meses por estrés y cuando volví todo seguía igual.', ['Estrés']],
        ['En la sala de profesores nos contenemos harto, nos reímos de lo que nos pasa.', ['Apoyo entre colegas']],
        ['Planillas, evidencias, el libro de clases digital, los informes para la superintendencia. Cada semana llega un formulario nuevo.', ['Burocracia', 'Liderazgo directivo']],
        ['Sí, este año lo pensé en serio. Miré ofertas en otras cosas, en editoriales.', ['Intención de abandonar']],
        ['cuando un niño que no leía en marzo te lee un cuento completo en octubre, eso no lo cambio por nada.', ['Vocación']],
      ],
    },
    {
      name: 'Entrevista 02 — Matías, Matemática',
      vars: { Dependencia: 'Particular subvencionado', Zona: 'Urbana', Experiencia: '0 a 5 años', Género: 'Hombre' },
      text: `P: ¿Cuánto tiempo llevas haciendo clases?

  R: Este es mi cuarto año. Llegué al colegio recién titulado y me dieron cinco cursos y una jefatura de inmediato. Nadie te prepara para eso en la universidad.

  P: ¿Qué es lo más difícil?

  R: Lo más difícil es que todo es urgente. Tienes que planificar, hacer las guías, adecuar las pruebas para los niños del PIE, responder correos de apoderados y además hacer clases. Las horas no lectivas se van en reuniones que podrían haber sido un correo.

  P: ¿Cómo es la relación con los apoderados?

  R: Depende. Hay familias que son un siete, que te escriben para agradecer. Pero hay otras que te escriben a las once de la noche por WhatsApp reclamando por una nota. Una vez un papá me esperó afuera del colegio para discutir un dos coma ocho. Ahí sentí harto estrés, no te voy a mentir.

  P: ¿Tienes alguna forma de desconectarte?

  R: Este año empecé a poner límites. Silencio el teléfono a las ocho y los domingos no abro el correo del colegio. También volví a jugar fútbol los jueves. Me costó, porque al principio sentía culpa, como que estaba fallando.

  P: ¿Y los colegas?

  R: El departamento de matemática es súper unido. Compartimos las guías y las pruebas, entonces no todos partimos de cero. El jefe de UTP también es joven y entiende. Cuando le dije que estaba colapsado me sacó una hora de reemplazos sin que tuviera que rogar.

  P: ¿Te ves haciendo clases en diez años?

  R: Me encanta enseñar. Cuando un cabro que odiaba la matemática entiende las ecuaciones y te dice "profe, era fácil", eso es impagable. Pero si las condiciones siguen así, no sé. Varios compañeros de generación ya se fueron a trabajar en análisis de datos y ganan el doble.`,
      quotes: [
        ['Llegué al colegio recién titulado y me dieron cinco cursos y una jefatura de inmediato.', ['Tiempo no lectivo insuficiente']],
        ['Tienes que planificar, hacer las guías, adecuar las pruebas para los niños del PIE, responder correos de apoderados y además hacer clases. Las horas no lectivas se van en reuniones que podrían haber sido un correo.', ['Tiempo no lectivo insuficiente', 'Burocracia']],
        ['Hay familias que son un siete, que te escriben para agradecer.', ['Relación con familias']],
        ['Pero hay otras que te escriben a las once de la noche por WhatsApp reclamando por una nota. Una vez un papá me esperó afuera del colegio para discutir un dos coma ocho. Ahí sentí harto estrés, no te voy a mentir.', ['Relación con familias', 'Estrés']],
        ['Silencio el teléfono a las ocho y los domingos no abro el correo del colegio. También volví a jugar fútbol los jueves.', ['Autocuidado']],
        ['Compartimos las guías y las pruebas, entonces no todos partimos de cero.', ['Apoyo entre colegas']],
        ['Cuando le dije que estaba colapsado me sacó una hora de reemplazos sin que tuviera que rogar.', ['Liderazgo directivo']],
        ['Cuando un cabro que odiaba la matemática entiende las ecuaciones y te dice "profe, era fácil", eso es impagable.', ['Vocación']],
        ['Pero si las condiciones siguen así, no sé. Varios compañeros de generación ya se fueron a trabajar en análisis de datos y ganan el doble.', ['Intención de abandonar']],
      ],
    },
    {
      name: 'Entrevista 03 — Rosa, educación básica rural',
      vars: { Dependencia: 'Municipal', Zona: 'Rural', Experiencia: '16 años o más', Género: 'Mujer' },
      text: `P: Cuéntame de tu escuela.

  R: Es una escuela multigrado, somos dos profesoras para cuarenta niños de primero a sexto. Queda a una hora de la comuna en micro, y en invierno a veces el camino se corta.

  P: ¿Cómo se organizan con tan pocas personas?

  R: Hacemos de todo. Somos profesoras, inspectoras, encargadas de convivencia, de la alimentación y a veces hasta de la limpieza. Los papeles los mandan igual que a un colegio de mil alumnos, y los tenemos que llenar las mismas dos personas.

  P: ¿Eso te genera estrés?

  R: Me genera estrés, sí, pero más que nada frustración. Lo administrativo no es lo que me cansa, lo que me cansa es sentir que nadie en el DAEM sabe cómo es estar acá. Mandan circulares con plazos de un día para otro.

  P: ¿Y la comunidad?

  R: La comunidad es lo mejor que tiene esta escuela. Las familias vienen a todo, si hay que arreglar el techo llegan los papás con herramientas. Acá el profesor todavía es alguien. Eso te da fuerza.

  P: ¿Cómo cuidas tu bienestar?

  R: Camino harto, tengo mi huerto y los fines de semana trato de no pensar en la escuela. Con los años aprendí que si no me cuido yo, nadie lo va a hacer. También hago terapia una vez al mes en la ciudad, aunque me cuesta pagarla.

  P: ¿Has pensado en irte a un colegio urbano?

  R: Me lo han ofrecido. Pero estos niños me necesitan, y yo los necesito a ellos. Llevo veintidós años aquí, enseñé a leer a los papás de mis alumnos de ahora.`,
      quotes: [
        ['Somos profesoras, inspectoras, encargadas de convivencia, de la alimentación y a veces hasta de la limpieza.', ['Tiempo no lectivo insuficiente']],
        ['Los papeles los mandan igual que a un colegio de mil alumnos, y los tenemos que llenar las mismas dos personas.', ['Burocracia']],
        ['Me genera estrés, sí, pero más que nada frustración. Lo administrativo no es lo que me cansa, lo que me cansa es sentir que nadie en el DAEM sabe cómo es estar acá.', ['Estrés', 'Liderazgo directivo']],
        ['Las familias vienen a todo, si hay que arreglar el techo llegan los papás con herramientas. Acá el profesor todavía es alguien.', ['Relación con familias']],
        ['Camino harto, tengo mi huerto y los fines de semana trato de no pensar en la escuela. Con los años aprendí que si no me cuido yo, nadie lo va a hacer. También hago terapia una vez al mes en la ciudad, aunque me cuesta pagarla.', ['Autocuidado']],
        ['Pero estos niños me necesitan, y yo los necesito a ellos. Llevo veintidós años aquí, enseñé a leer a los papás de mis alumnos de ahora.', ['Vocación']],
      ],
    },
    {
      name: 'Entrevista 04 — Jorge, Historia',
      vars: { Dependencia: 'Municipal', Zona: 'Urbana', Experiencia: '6 a 15 años', Género: 'Hombre' },
      text: `P: ¿Cómo describirías tu trabajo hoy?

  R: Como apagar incendios. Llegas con una clase planificada y en la mañana hubo una pelea en el patio, entonces la clase se transforma en una conversación sobre convivencia. Y está bien, es parte del trabajo, pero después igual te piden haber cubierto la unidad.

  P: ¿Cuánto trabajas fuera del horario?

  R: Calculo que unas diez horas a la semana. Corrijo ensayos en la micro, preparo presentaciones los domingos. Mi pareja dice que estoy casado con el colegio.

  P: ¿Cómo está tu salud?

  R: Duermo mal. Me despierto a las cuatro pensando en lo que me falta. El médico me dijo que era estrés y me dio pastillas para dormir. A veces llego a la sala y no tengo energía para nada, siento que actúo de profesor en vez de serlo.

  P: ¿Qué rol juega la dirección?

  R: La directora anterior te acompañaba, entraba a las salas, te decía qué estaba bien. La nueva solo aparece para pedir resultados del SIMCE. Hay mucha presión por los números y poco interés por cómo estamos nosotros.

  P: ¿Hay algo que te mantenga?

  R: Los cabros. Cuando discutimos sobre la dictadura y un estudiante que nunca habla levanta la mano para contar lo que le pasó a su abuelo, ahí entiendo para qué estoy. Pero si me ofrecen algo en un museo o en investigación, me voy. Lo digo sin culpa.`,
      quotes: [
        ['Llegas con una clase planificada y en la mañana hubo una pelea en el patio, entonces la clase se transforma en una conversación sobre convivencia.', ['Tiempo no lectivo insuficiente']],
        ['Calculo que unas diez horas a la semana. Corrijo ensayos en la micro, preparo presentaciones los domingos. Mi pareja dice que estoy casado con el colegio.', ['Trabajo en casa']],
        ['Duermo mal. Me despierto a las cuatro pensando en lo que me falta. El médico me dijo que era estrés y me dio pastillas para dormir.', ['Estrés']],
        ['A veces llego a la sala y no tengo energía para nada, siento que actúo de profesor en vez de serlo.', ['Agotamiento emocional']],
        ['La directora anterior te acompañaba, entraba a las salas, te decía qué estaba bien. La nueva solo aparece para pedir resultados del SIMCE.', ['Liderazgo directivo']],
        ['Cuando discutimos sobre la dictadura y un estudiante que nunca habla levanta la mano para contar lo que le pasó a su abuelo, ahí entiendo para qué estoy.', ['Vocación']],
        ['Pero si me ofrecen algo en un museo o en investigación, me voy. Lo digo sin culpa.', ['Intención de abandonar']],
      ],
    },
    {
      name: 'Entrevista 05 — Daniela, educación diferencial',
      vars: { Dependencia: 'Particular subvencionado', Zona: 'Urbana', Experiencia: '6 a 15 años', Género: 'Mujer' },
      text: `P: ¿En qué consiste tu trabajo en el colegio?

  R: Soy educadora diferencial del programa de integración. Atiendo a veintiocho estudiantes repartidos en siete cursos, y por cada uno tengo que hacer un plan, evaluaciones, informes a la familia y reuniones con los profesores de asignatura.

  P: Suena a mucho papeleo.

  R: Es muchísimo. Te diría que la mitad de mi tiempo se va en formularios para que el programa no pierda la subvención. Hay informes que nadie lee, pero si falta uno en la fiscalización nos multan. Termino los informes en mi casa casi todas las noches.

  P: ¿Cómo es trabajar con los profesores de aula?

  R: Con algunos es una maravilla, planificamos juntos y co-enseñamos. Con otros sientes que eres una visita, que molestas. Eso desgasta mucho, porque tienes que pelear por cada adecuación.

  P: ¿Y con las familias?

  R: Las familias de mis estudiantes suelen estar muy cansadas. Muchas mamás crían solas y trabajan todo el día. Yo trato de acompañarlas, pero a veces llamo diez veces para una reunión y no llega nadie.

  P: ¿Cómo estás tú?

  R: Estoy agotada, para ser honesta. Siento que doy y doy y que nunca alcanza. Este año empecé a ir a yoga y tengo un grupo de educadoras con las que nos juntamos una vez al mes a conversar. Eso me ordena la cabeza.

  P: ¿Por qué sigues?

  R: Porque vi a un niño con autismo que no hablaba decir su nombre frente al curso. Esas cosas te marcan para siempre.`,
      quotes: [
        ['Atiendo a veintiocho estudiantes repartidos en siete cursos, y por cada uno tengo que hacer un plan, evaluaciones, informes a la familia y reuniones con los profesores de asignatura.', ['Tiempo no lectivo insuficiente']],
        ['Te diría que la mitad de mi tiempo se va en formularios para que el programa no pierda la subvención. Hay informes que nadie lee, pero si falta uno en la fiscalización nos multan.', ['Burocracia']],
        ['Termino los informes en mi casa casi todas las noches.', ['Trabajo en casa']],
        ['Con otros sientes que eres una visita, que molestas.', ['Apoyo entre colegas']],
        ['Muchas mamás crían solas y trabajan todo el día. Yo trato de acompañarlas, pero a veces llamo diez veces para una reunión y no llega nadie.', ['Relación con familias']],
        ['Estoy agotada, para ser honesta. Siento que doy y doy y que nunca alcanza.', ['Agotamiento emocional']],
        ['Este año empecé a ir a yoga y tengo un grupo de educadoras con las que nos juntamos una vez al mes a conversar. Eso me ordena la cabeza.', ['Autocuidado', 'Apoyo entre colegas']],
        ['Porque vi a un niño con autismo que no hablaba decir su nombre frente al curso. Esas cosas te marcan para siempre.', ['Vocación']],
      ],
    },
    {
      name: 'Entrevista 06 — Felipe, Educación Física',
      vars: { Dependencia: 'Municipal', Zona: 'Rural', Experiencia: '0 a 5 años', Género: 'Hombre' },
      text: `P: ¿Cómo llegaste a este liceo?

  R: Postulé por la Alta Dirección Pública de la comuna y me tocó un liceo técnico en la precordillera. Hago Educación Física y además coordino los talleres deportivos de la tarde.

  P: ¿Cómo es tu carga de trabajo?

  R: Distinta a la de mis colegas de aula, porque corrijo menos. Pero los talleres terminan a las seis y los campeonatos son los sábados. Si sumas los traslados con los estudiantes, trabajo fácil cincuenta horas a la semana y me pagan cuarenta y cuatro.

  P: ¿Cómo manejas el cansancio?

  R: Entreno, obvio. Para mí el deporte es el cable a tierra. También me fijé reglas: no contesto mensajes de apoderados fuera del horario y lo dejé claro en la primera reunión. Algunos se molestaron, pero se acostumbraron.

  P: ¿Qué te dicen las familias?

  R: En general valoran mucho el deporte. Para muchos chiquillos el taller es la razón para no faltar al liceo. Los papás me lo agradecen harto.

  P: ¿Y la dirección?

  R: El director nos apoya, consigue buses, pelea por recursos. El problema es que todo pasa por la plataforma del ministerio y hay que subir evidencias de cada actividad: fotos, listas de asistencia, actas. Le dedico una tarde completa a la semana a eso.

  P: ¿Te quedarías?

  R: Por ahora sí. Siento que aquí hago una diferencia real. Pero no sé si con familia podría seguir con estos horarios.`,
      quotes: [
        ['Si sumas los traslados con los estudiantes, trabajo fácil cincuenta horas a la semana y me pagan cuarenta y cuatro.', ['Tiempo no lectivo insuficiente']],
        ['Entreno, obvio. Para mí el deporte es el cable a tierra. También me fijé reglas: no contesto mensajes de apoderados fuera del horario y lo dejé claro en la primera reunión.', ['Autocuidado']],
        ['Para muchos chiquillos el taller es la razón para no faltar al liceo. Los papás me lo agradecen harto.', ['Relación con familias', 'Vocación']],
        ['El director nos apoya, consigue buses, pelea por recursos.', ['Liderazgo directivo']],
        ['hay que subir evidencias de cada actividad: fotos, listas de asistencia, actas. Le dedico una tarde completa a la semana a eso.', ['Burocracia']],
        ['Pero no sé si con familia podría seguir con estos horarios.', ['Intención de abandonar']],
      ],
    },
    {
      name: 'Entrevista 07 — Ana María, Ciencias',
      vars: { Dependencia: 'Particular subvencionado', Zona: 'Urbana', Experiencia: '16 años o más', Género: 'Mujer' },
      text: `P: ¿Cómo ha cambiado la docencia desde que empezaste?

  R: Muchísimo. Cuando empecé, hace veinticinco años, el trabajo era enseñar. Ahora enseñar es una parte chica. El resto es registrar, evidenciar, responder y justificar. La plataforma te pide subir la planificación clase a clase y después la jefa de UTP te la devuelve por un formato.

  P: ¿Cómo te afecta eso?

  R: Me agota más el papeleo que los estudiantes. Los estudiantes me cargan las pilas; las planillas me las descargan. Hay días que llego a la casa y no puedo ni conversar con mi marido, me tiro en el sillón.

  P: ¿Has tenido problemas de salud?

  R: Tuve un episodio de crisis de pánico hace tres años, en medio de una reunión de apoderados. Un papá me gritó delante de todos por una nota de su hija y me bloqueé. Desde ahí voy a una psicóloga y aprendí a reconocer cuando el estrés me está pasando la cuenta.

  P: ¿Cómo es la relación con tus colegas?

  R: Es mi familia del colegio. Almorzamos juntas todos los días, aunque sean quince minutos. Nos turnamos para cubrir cuando alguna tiene que ir al médico. Si no fuera por ellas, ya me habría ido.

  P: ¿Te has planteado jubilar antes?

  R: Lo estoy calculando. Me faltan seis años y no sé si llego. Me da pena, porque me encanta el laboratorio, ver la cara de los chiquillos cuando algo cambia de color. Pero el cuerpo me está pidiendo parar.`,
      quotes: [
        ['El resto es registrar, evidenciar, responder y justificar. La plataforma te pide subir la planificación clase a clase y después la jefa de UTP te la devuelve por un formato.', ['Burocracia', 'Liderazgo directivo']],
        ['Me agota más el papeleo que los estudiantes. Los estudiantes me cargan las pilas; las planillas me las descargan.', ['Burocracia', 'Agotamiento emocional']],
        ['Hay días que llego a la casa y no puedo ni conversar con mi marido, me tiro en el sillón.', ['Agotamiento emocional']],
        ['Un papá me gritó delante de todos por una nota de su hija y me bloqueé.', ['Relación con familias', 'Estrés']],
        ['Desde ahí voy a una psicóloga y aprendí a reconocer cuando el estrés me está pasando la cuenta.', ['Autocuidado', 'Estrés']],
        ['Almorzamos juntas todos los días, aunque sean quince minutos.', ['Apoyo entre colegas']],
        ['Nos turnamos para cubrir cuando alguna tiene que ir al médico.', ['Apoyo entre colegas']],
        ['Lo estoy calculando. Me faltan seis años y no sé si llego.', ['Intención de abandonar']],
        ['me encanta el laboratorio, ver la cara de los chiquillos cuando algo cambia de color.', ['Vocación']],
      ],
    },
    {
      name: 'Entrevista 08 — Ignacio, Inglés',
      vars: { Dependencia: 'Particular subvencionado', Zona: 'Rural', Experiencia: '6 a 15 años', Género: 'Hombre' },
      text: `P: ¿Cómo es tu jornada?

  R: Hago inglés de quinto básico a cuarto medio, son once cursos. Entre clase y clase hay cinco minutos y en esos cinco minutos tengo que cambiar de sala, conectar el proyector y acordarme de en qué iba cada curso.

  P: ¿Te alcanza el tiempo?

  R: Nunca. Las horas no lectivas existen en el papel, pero en la práctica te las ocupan con reemplazos. Si un colega falta, el que tiene hora libre lo cubre. Entonces la planificación la hago en la casa, y las pruebas también.

  P: ¿Cómo te sientes al final del semestre?

  R: Reventado. En julio y en diciembre me enfermo siempre, como si el cuerpo esperara las vacaciones para colapsar. Este año tuve una semana en que no pude levantarme. No era flojera, era que no podía.

  P: ¿Hay espacios de apoyo?

  R: Con los profes jóvenes armamos un grupo de WhatsApp para compartir material y para desahogarnos. Ayuda bastante, uno se da cuenta de que no es el único. La dirección hizo una jornada de autocuidado, pero fue un viernes después de clases y terminó siendo una carga más.

  P: ¿Qué te gustaría que cambiara?

  R: Que se respetaran las horas no lectivas y que se eliminara la mitad de los registros. Con eso solo ya cambiaría todo. Me gusta enseñar inglés, me gusta ver a un estudiante del campo hablar con un turista. No quiero irme, pero tampoco quiero enfermarme.`,
      quotes: [
        ['Entre clase y clase hay cinco minutos y en esos cinco minutos tengo que cambiar de sala, conectar el proyector y acordarme de en qué iba cada curso.', ['Tiempo no lectivo insuficiente']],
        ['Las horas no lectivas existen en el papel, pero en la práctica te las ocupan con reemplazos. Si un colega falta, el que tiene hora libre lo cubre. Entonces la planificación la hago en la casa, y las pruebas también.', ['Tiempo no lectivo insuficiente', 'Trabajo en casa']],
        ['Reventado. En julio y en diciembre me enfermo siempre, como si el cuerpo esperara las vacaciones para colapsar. Este año tuve una semana en que no pude levantarme.', ['Agotamiento emocional']],
        ['Ayuda bastante, uno se da cuenta de que no es el único.', ['Apoyo entre colegas']],
        ['La dirección hizo una jornada de autocuidado, pero fue un viernes después de clases y terminó siendo una carga más.', ['Liderazgo directivo']],
        ['Que se respetaran las horas no lectivas y que se eliminara la mitad de los registros.', ['Tiempo no lectivo insuficiente', 'Burocracia']],
        ['me gusta ver a un estudiante del campo hablar con un turista. No quiero irme, pero tampoco quiero enfermarme.', ['Vocación', 'Intención de abandonar']],
      ],
    },
  ],
  groups: [
    ['Escuelas rurales', 'Zona', 'Rural'],
    ['Más de 15 años de experiencia', 'Experiencia', '16 años o más'],
  ],
  memos: [
    ['La burocracia como fuente principal de desgaste', 'Burocracia',
      'Varios entrevistados distinguen entre el cansancio de enseñar (que "carga las pilas") y el de registrar y evidenciar (que "descarga"). Revisar si esta distinción aparece en todas las dependencias o solo en particulares subvencionados.'],
    ['El apoyo entre colegas amortigua, pero no resuelve', 'Apoyo entre colegas',
      'La sala de profesores y los grupos de WhatsApp aparecen como contención emocional. Ojo: nadie dice que el apoyo de colegas reduzca la carga; reduce la soledad. Buscar casos negativos.'],
    ['Vocación e intención de abandonar conviven', 'Intención de abandonar',
      'Casi todos los que piensan irse dan, en la misma respuesta, una razón vocacional para quedarse. Puede ser un patrón de ambivalencia más que dos posiciones distintas.'],
  ],
  pdf: {
    name: 'Informe de clima laboral docente 2026',
    text: `DOCUMENTO FICTICIO · CREADO PARA EL PROYECTO DE EJEMPLO
Informe de clima laboral docente 2026
Liceo Los Aromos · Equipo de convivencia escolar · Agosto de 2026
1. Presentación
Este informe resume la encuesta de clima laboral respondida por 46 de los 52 docentes del liceo
durante julio. Su propósito es orientar las decisiones del segundo semestre sobre carga de trabajo y
bienestar del equipo.
2. Principales resultados
AFIRMACIÓN DE ACUERDO
Las horas no lectivas me alcanzan para planificar y corregir 18 %
Trabajo en tareas del liceo fuera de mi jornada al menos tres días por semana 74 %
Los registros y plataformas me quitan tiempo de enseñar 81 %
Cuento con el apoyo de mis colegas cuando lo necesito 87 %
El equipo directivo se preocupa por mi bienestar 39 %
n = 46. Escala de cinco puntos; «de acuerdo» suma «de acuerdo» y «muy de acuerdo».
3. Tiempo dedicado a tareas administrativas
Horas semanales declaradas, promedio por tipo de tarea:
Libro de clases digital 3,1 h
Evidencias en plataformas 2,5 h
Informes a apoderados 1,8 h
Planillas de UTP 1,5 h
Las respuestas abiertas repiten una misma idea: el tiempo que se va en registrar y evidenciar es tiempo
que no se dedica a preparar clases. Varios docentes señalan que completan estas tareas en la noche o
el fin de semana.
Informe de clima laboral docente 2026 1

4. Lo que dicen los docentes
«En la sala de profesores nos sostenemos entre nosotros. Lo que falta es que alguien de arriba
pregunte cómo estamos antes de pedir otra planilla.»
Respuesta abierta, docente de enseñanza media.
Las menciones al apoyo entre colegas son, por lejos, las más positivas de la encuesta. En cambio, la
relación con el equipo directivo aparece asociada a exigencias y plazos.
5. Recomendaciones para el segundo semestre
Proteger las horas no lectivas: no usarlas para reemplazos salvo emergencias.
Reducir a la mitad las planillas de evidencias que pide la UTP.
Agendar las actividades de autocuidado dentro de la jornada, no después de clases.
6. Próximos pasos
El equipo de convivencia presentará estos resultados en el consejo de profesores de septiembre y
repetirá la encuesta en diciembre para comparar.
Informe de clima laboral docente 2026 2`,
    regions: [
      [{ name: 'Tabla: principales resultados de la encuesta' }, ['Tiempo no lectivo insuficiente', 'Trabajo en casa', 'Burocracia']],
      [{ name: 'Gráfico: horas semanales en tareas administrativas' }, ['Burocracia']],
      [{ from: 'Las respuestas abiertas', to: 'el fin de semana.' }, ['Burocracia', 'Trabajo en casa']],
      [{ from: '«En la sala de profesores', to: 'docente de enseñanza media.' }, ['Apoyo entre colegas', 'Liderazgo directivo']],
      [{ from: 'Proteger las horas', to: 'no después de clases.' }, ['Tiempo no lectivo insuficiente', 'Autocuidado']],
    ],
    memo: [
      'El informe confirma lo que cuentan las entrevistas',
      'La encuesta del liceo (87 % siente apoyo de colegas, 39 % del equipo directivo) repite el contraste de las entrevistas: la contención viene de los pares, la presión de arriba. Sirve para triangular, pero es otro liceo: no mezclar las cifras con los casos.',
    ],
  },
  study: {
    questions: [
      ['¿Cómo está el bienestar de los profesores?', '2026-11-03T15:20:00.000Z'],
      ['¿Qué hace que los profesores sigan o se vayan?', '2026-11-18T14:05:00.000Z', 'era muy amplia y casi todos hablaban de irse'],
    ],
    belief: ['Que se van por la plata y que los más jóvenes aguantan menos.', '2026-11-03T15:24:00.000Z'],
    subquestions: ['¿Qué los cansa?', '¿Qué los sostiene?', '¿Qué los hace pensar en irse?'],
    findings: [
      {
        claims: [
          ['El apoyo entre colegas amortigua, pero no resuelve', '2026-11-20T13:10:00.000Z'],
          ['El apoyo de los colegas es sobre todo compañía', '2026-12-04T16:40:00.000Z'],
        ],
        answers: 1,
        support: ['Ayuda bastante', 'Almorzamos juntas', 'En la sala de profesores'],
        against: ['Compartimos las guías', 'Nos turnamos', 'Con otros sientes'],
        explanation: [
          'Para varios profesores, los colegas son con quienes se desahogan. Ignacio lo cuenta así:',
          'No es igual para todos. En el departamento de Matías también se ahorran trabajo:',
          'La diferencia parece estar en qué comparten: solo el ánimo, o también las tareas.',
        ],
        placed: [['Ayuda bastante', 1], ['Compartimos las guías', 2]],
      },
      {
        claims: [['Lo que más cansa no es enseñar, es el papeleo', '2026-11-25T18:30:00.000Z']],
        answers: 0,
        support: ['Me agota más el papeleo', 'Te diría que la mitad', 'hay que subir evidencias', 'Planillas, evidencias'],
        against: ['Me genera estrés'],
        explanation: [
          'Varios separan la sala de clases de todo lo que hay que llenar después. Ana María lo dice directo:',
          'Rosa lo ve distinto. En su escuela rural los papeles también sobran, pero lo que la cansa es otra cosa:',
        ],
        placed: [['Me agota más el papeleo', 1], ['Me genera estrés', 2]],
      },
      {
        claims: [['El trabajo se termina en la casa', '2026-12-09T12:15:00.000Z']],
        answers: 0,
        support: ['Me las llevo a la casa', 'Calculo que unas diez horas', 'Termino los informes', 'Las horas no lectivas existen'],
        against: [],
      },
    ],
    notes: [['Compartimos las guías', 'Aquí también les ahorra trabajo.']],
    method: 'Leí {{interviews}} y marqué en ellas {{phrases}} con {{labels}}. El primer hallazgo decía antes {{first}}. Lo cambié porque no decía en qué consiste ese apoyo.',
  },
  picture: {
    name: 'Diario mural de la sala de profesores',
    regions: [
      ['Recordatorio de UTP: planificaciones y evidencias a la plataforma', ['Burocracia']],
      ['Taller de autocuidado obligatorio, después de clases', ['Liderazgo directivo', 'Autocuidado'],
        'El mismo reclamo de Ignacio (entrevista 08): el autocuidado se agenda fuera de la jornada y termina siendo una carga más.'],
      ['Calendario de reemplazos de agosto', ['Tiempo no lectivo insuficiente']],
      ['Nota de agradecimiento a Paula', ['Apoyo entre colegas'],
        'Coincide con la entrevista 01: la Paula cubrió los cursos de Carolina. El diario mural muestra el apoyo que no sale en los registros oficiales.'],
      ['Planillas de notas a las 23:40', ['Trabajo en casa', 'Burocracia']],
    ],
  },
  network: {
    name: 'Modelo de desgaste docente',
    nodes: ['Burocracia', 'Tiempo no lectivo insuficiente', 'Trabajo en casa', 'Agotamiento emocional', 'Estrés', 'Apoyo entre colegas', 'Intención de abandonar', 'Vocación'],
    links: [
      ['Burocracia', 'es causa de', 'Tiempo no lectivo insuficiente'],
      ['Tiempo no lectivo insuficiente', 'es causa de', 'Trabajo en casa'],
      ['Trabajo en casa', 'es causa de', 'Agotamiento emocional'],
      ['Estrés', 'está asociado con', 'Agotamiento emocional'],
      ['Apoyo entre colegas', 'contradice', 'Agotamiento emocional'],
      ['Agotamiento emocional', 'es causa de', 'Intención de abandonar'],
      ['Vocación', 'contradice', 'Intención de abandonar'],
    ],
  },
}
