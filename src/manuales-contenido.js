// ─── MANUALES POR ÁREA ───────────────────────────────────────────────────────
// (2026-12-05, a pedido de Fredy) Contenido de los manuales de ATLAS. Es solo texto: para actualizar un manual se edita este archivo
// (y la fecha `actualizado`). Cada manual pertenece a un `area`; la pantalla «📖 Manuales» solo muestra los de las áreas que la persona
// ya tiene activas en su rol o lista propia (el administrador ve todos).
//
// Formato de cada sección: { id, icono, titulo, donde, resumen, pasos:[], reglas:[], tabla:{cabeceras,filas}, ojo:[], noHace:[], faq:[[pregunta, respuesta]] }
// Todos los campos menos id, icono y titulo son opcionales. Las reglas y cifras se explican como funciona ATLAS; no son asesoría legal ni contable.

export const MANUALES = [
  {
    id: "nomina",
    area: "nomina",
    icono: "👷",
    titulo: "Nómina",
    descripcion: "Cómo se registran las novedades, se pagan las quincenas y se liquida al personal en ATLAS.",
    actualizado: "2026-12-05",
    secciones: [
      {
        id: "vision",
        icono: "🧭",
        titulo: "Cómo está organizada la Nómina",
        donde: "Menú Talento Humano → Nómina",
        resumen: "Nómina trabaja por quincenas y por tipo de nómina. Cada trabajador tiene en su ficha el tipo que le corresponde y de eso dependen las reglas de pago.",
        tabla: {
          cabeceras: ["Tipo de nómina", "Cómo se le paga", "Pantalla"],
          filas: [
            ["Fiscal", "Sueldo de la ficha, con seguridad social, auxilio y prestaciones.", "Nómina Fiscal"],
            ["Fiscal Destajo", "Pago por producción con vínculo fiscal; las vacaciones van dentro del sueldo.", "Nómina Fiscal Destajo"],
            ["Destajo", "Lo que produce en la quincena (con o sin «Salario mínimo garantizado»).", "Nómina Destajo"],
            ["Prestación de Servicios", "Honorarios, sin prestaciones.", "Nómina Prestación de Servicios"],
          ],
        },
        reglas: [
          "El menú de Nómina se divide en grupos: Nómina Producción, Personal, Novedades, Liquidaciones y Reporte de Nómina. Cada persona ve solo lo que su rol permite.",
          "Los líderes de área entran con un menú corto (producción, horas, permisos y, si se les da, asistencia y resumen) y solo ven a la gente de su área.",
          "Los valores de nómina (sueldo, valor hora, salario mínimo) se toman de la ficha de cada trabajador y de los parámetros de ATLAS; puedes consultarlos en Administración → Centro de parámetros → «Nómina: reglas de pago».",
        ],
        ojo: ["Este manual explica cómo funciona ATLAS. No es asesoría legal ni contable; ante dudas laborales o tributarias consulta a tu abogado o contador."],
      },
      {
        id: "permisos",
        icono: "🗓️",
        titulo: "Permisos y días completos",
        donde: "Nómina → Novedades → Permisos (Calendario) → «Nueva Ausencia»",
        resumen: "Aquí se registra todo lo que hace que alguien no esté: permisos por horas, vacaciones, incapacidades y licencias.",
        pasos: [
          "Abre Permisos (Calendario) y pulsa «Nueva Ausencia».",
          "Elige al trabajador (hay lupa para buscar) y el motivo.",
          "En un permiso por horas escribe la fecha, la hora inicial y la hora final. ATLAS no deja guardar un permiso sin esos tres datos.",
          "Si la persona va a faltar el día completo, marca la casilla de día completo: queda como Licencia No Remunerada, sin horas.",
          "Revisa el cuadro de cobro que aparece (cuántas horas y cuánto se descontaría) y guarda.",
        ],
        reglas: [
          "Un permiso por horas se cobra: valor de la hora = sueldo de la ficha ÷ 210. Si el trabajador de Destajo no tiene sueldo en la ficha, se usa el salario mínimo ÷ 210.",
          "Esto aplica a permisos desde el 16 de noviembre de 2026; los anteriores no se tocan.",
          "Un día completo sin venir no se repone con horas: se descuenta un día de sueldo (sueldo ÷ 30). Cuenta igual para Fiscal, Fiscal Destajo y Destajo, también con mínimo garantizado.",
          "No se cobran como permiso por horas los motivos protegidos: vacaciones, incapacidad y licencias.",
          "Desde el cuarto permiso del mes ATLAS muestra una alerta amarilla «ya lleva 4 permisos o más». Ya no pide código de gerencia; solo avisa. El cobro es desde el primer permiso.",
          "Si la persona sí vino a trabajar ese día pero no marcó en el huellero, marca la casilla «Sí vino a trabajar ese día»: en el historial sale como «Asistió y tuvo permiso».",
        ],
        faq: [
          ["¿Un permiso significa que la persona no vino?", "No. Un permiso por horas es solo parte de la jornada; el historial de asistencia lo distingue como «Asistió y tuvo permiso»."],
          ["¿Cómo distingo un permiso largo de un día completo?", "Un día completo se registra con la casilla de día completo (Licencia No Remunerada, sin horas). Un permiso por horas tiene hora inicial y final; si esas horas cubren toda la jornada, ATLAS lo etiqueta «Día completo» para que lo veas."],
        ],
      },
      {
        id: "reposicion",
        icono: "🔁",
        titulo: "Reposición de horas",
        donde: "Nómina → Novedades → Reposición de horas",
        resumen: "Si alguien repone las horas de un permiso dentro de la misma quincena, no se le cobran.",
        pasos: [
          "Abre Reposición de horas y busca al trabajador y su permiso.",
          "Registra la reposición: horas en otro horario, o canje de horas extras.",
          "El cuadro muestra cuántas horas faltan por reponer y las horas extras disponibles para canjear.",
        ],
        reglas: [
          "El plazo para reponer es hasta el fin de la quincena del permiso.",
          "El canje es hora por hora, sin recargo.",
          "Las horas extras que se usan para reponer dejan de pagarse en efectivo.",
          "Cobro final = (horas del permiso − horas repuestas en la quincena) × valor hora.",
        ],
        noHace: ["No repone permisos de día completo: esos se descuentan como un día sin sueldo."],
      },
      {
        id: "retardos",
        icono: "🕒",
        titulo: "Retardos",
        donde: "Nómina → Novedades → Retardos del mes",
        resumen: "Los retardos se cuentan por mes completo. Los tres primeros no cuestan; desde el cuarto cada retardo descuenta una hora.",
        reglas: [
          "No hay tolerancia: pasada la hora de entrada del turno, ya es retardo.",
          "Los 3 primeros retardos del mes son libres. Desde el 4.º, cada retardo descuenta 1 hora (sueldo ÷ 210) en la quincena en que ocurrió.",
          "Aplica a Fiscal, Fiscal Destajo y Destajo. Si el trabajador no tiene sueldo en la ficha, se cuenta el retardo pero no se calcula descuento.",
          "La persona recibe un correo automático por cada retardo, avisando cuántos lleva y desde cuál empieza el descuento.",
          "Los retardos anteriores al 16 de noviembre de 2026 cuentan para el conteo pero no se descuentan (esa quincena ya se pagó).",
          "En Destajo los retardos se descuentan siempre, con o sin salario mínimo garantizado.",
        ],
        ojo: ["Marcar o corregir retardos requiere el permiso «Marcar retardos» en el rol."],
      },
      {
        id: "vacaciones",
        icono: "🏖️",
        titulo: "Vacaciones",
        donde: "Nómina → Novedades → Vacaciones y Motivos de Ausencia",
        resumen: "Las vacaciones se registran como ausencia con motivo «Vacaciones». Cómo se pagan depende del tipo de nómina.",
        tabla: {
          cabeceras: ["Tipo de nómina", "Dónde está el pago de las vacaciones"],
          filas: [
            ["Fiscal y Fiscal Destajo", "Ya van dentro del sueldo de la quincena. No se suman otra vez."],
            ["Destajo", "Se pagan aparte del neto (desprendible de vacaciones). Valor del día = sueldo ÷ 30. Se suman en el «Total a pagar»."],
          ],
        },
        reglas: [
          "En el cierre de quincena de Destajo, el tablero muestra «Total a pagar (neto + vacaciones)» y «Vacaciones disfrutadas». El neto de producción sigue aparte.",
          "Las provisiones de vacaciones, cesantías y prima son otra cosa: se van acumulando y no se pagan en esa quincena, por eso no entran en el total a pagar.",
          "Dar vacaciones requiere autorización: pide la clave fija de autorización (el administrador está exento y queda registrado).",
        ],
      },
      {
        id: "incapacidades",
        icono: "🏥",
        titulo: "Incapacidades",
        donde: "Nómina → Novedades (registro) y Liquidaciones → Incapacidades por cobrar",
        resumen: "Una incapacidad se registra como ausencia. Solo en Nómina Fiscal suma al pago de la quincena.",
        reglas: [
          "En Fiscal: se paga con piso de salario mínimo ÷ 30 por día, y lo que corresponde a EPS o ARL queda en «Incapacidades por cobrar».",
          "En Fiscal Destajo y Destajo (con o sin mínimo garantizado) no se suma ni se resta: el pago fijo del mínimo garantizado queda completo.",
          "En todos los casos la incapacidad queda registrada y cuenta en las estadísticas (Dashboard por motivo de ausencia, calendario).",
          "«Incapacidades por cobrar» (lo que se le cobra a EPS o ARL) solo existe para Nómina Fiscal.",
        ],
      },
      {
        id: "destajo",
        icono: "💼",
        titulo: "Nómina Destajo: cómo se calcula",
        donde: "Nómina → Reporte de Nómina → Nómina Destajo",
        resumen: "Al trabajador de Destajo se le paga lo que produjo. El «Salario mínimo garantizado» de la ficha cambia qué se le descuenta.",
        tabla: {
          cabeceras: ["Tipo", "Permisos por horas", "Retardos", "Día completo sin venir"],
          filas: [
            ["Con «Salario mínimo garantizado»", "Siempre se descuentan", "Siempre", "Se descuenta el sueldo del día"],
            ["Sin mínimo garantizado, produjo ≥ mínimo de la quincena", "No se descuentan", "Siempre", "Se descuenta"],
            ["Sin mínimo garantizado, produjo < mínimo", "Se descuentan", "Siempre", "Se descuenta"],
          ],
        },
        reglas: [
          "Mínimo de la quincena = salario mínimo ÷ 2 + auxilio de la ficha ÷ 2.",
          "«Produjo» = producción registrada (o causación manual) + horas sueltas. «Pagar por día» no usa esta regla: siempre descuenta.",
          "La «Ayuda salario mínimo garantizado» solo aplica a quien tiene el mínimo garantizado en la ficha.",
          "Ajustes manuales (botón 🛠 Ajuste): solo para Destajo sin mínimo garantizado. «Manual» en la fila significa causación manual: reemplaza a la producción registrada.",
          "Los cobros de bodega, permisos y retardos aparecen en tarjetas separadas arriba de la tabla.",
        ],
        ojo: ["Si un trabajador debe cobrar solo lo que produjo, verifica que no tenga un ajuste manual olvidado: el ajuste se suma o resta al neto."],
        faq: [
          ["¿Por qué a un Destajo con 3 h de permiso no se le descontó?", "Porque no tiene mínimo garantizado y produjo igual o más que el mínimo de la quincena. Si produjera menos, sí se descontaría."],
          ["¿El tablero suma las vacaciones?", "Sí: la tarjeta «Total a pagar» es neto + vacaciones disfrutadas. «Neto a pagar (producción)» muestra solo la producción."],
        ],
      },
      {
        id: "cierre",
        icono: "✅",
        titulo: "Cierre de quincena",
        donde: "En cada pantalla de nómina → «Confirmar y guardar liquidación de la quincena»",
        resumen: "Cuando revisas la quincena y estás de acuerdo, la confirmas y queda guardada como liquidación.",
        pasos: [
          "Elige año, mes y quincena (y el área si quieres ver solo una).",
          "Pulsa «Calcular» y revisa tarjetas y tabla. Usa la lupa para buscar a una persona y «Exportar a Excel» si necesitas la tabla.",
          "Pulsa «Confirmar y guardar liquidación de la quincena». Los cobros de esa quincena quedan marcados como cobrados.",
        ],
        reglas: [
          "Para corregir una quincena ya guardada se usa «Abrir quincena para editar». Requiere el permiso de abrir y cerrar quincenas y la clave fija de autorización (el administrador está exento y queda registrado).",
          "Una quincena abierta no se cierra sola: hay que volver a confirmarla.",
          "Al abrir la quincena, los cobros que habían quedado en $0 por la regla de Destajo se restauran para recalcular.",
        ],
        ojo: ["Si ya se pagó la quincena, abrirla y recalcularla no cambia lo pagado; avisa a quien corresponda."],
      },
      {
        id: "deducciones",
        icono: "🧾",
        titulo: "Deducciones y cobros",
        donde: "Nómina → Novedades → Deducciones",
        resumen: "Reúne lo que se le descuenta al trabajador: cobros de bodega, cobros manuales y cobros de permisos.",
        reglas: [
          "Los cobros de Bodega vienen del Dado por Cumplido; los manuales se agregan a mano (requiere permiso «Agregar cobros manuales»).",
          "Los cobros de permisos por horas se generan solos desde Permisos. Si faltan, el administrador usa el botón «Sincronizar permisos».",
          "Un cobro ya cobrado no se modifica. Si Destajo no descuenta un permiso (produjo ≥ mínimo), el cobro queda cobrado con valor $0 y no aparece en la lista.",
        ],
      },
      {
        id: "liquidaciones",
        icono: "🧮",
        titulo: "Liquidaciones y provisión",
        donde: "Nómina → Liquidaciones",
        resumen: "Aquí se liquida a quien se retira y se mira cuánto hay provisionado de prestaciones.",
        pasos: [
          "Provisión (hasta hoy): elige la fecha de corte y el área, pulsa «Calcular provisión» y luego «Descargar Excel» para tener el listado con formato.",
          "Liquidación de Trabajador: liquida a quien se retira.",
          "Días No Justificados y Préstamos: control de faltas sin justificar y de préstamos al personal.",
        ],
        reglas: [
          "La provisión necesita la fecha de ingreso en la ficha; quien no la tiene sale en la hoja «Sin fecha de ingreso» del Excel.",
          "El retiro y la reactivación de personal piden la clave fija de autorización (el administrador está exento).",
        ],
        noHace: ["La provisión es un cálculo informativo; no es la liquidación final de un retiro."],
      },
    ],
  },
];
