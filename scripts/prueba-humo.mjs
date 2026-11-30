/* Prueba de punta a punta contra el despliegue real, con personas ficticias. */
import ExcelJS from 'exceljs';
import ExcelJSZip from 'jszip';

const BASE = process.env.BASE_URL ?? 'http://localhost:8080';
const ADMIN = process.env.ADMIN_DOCUMENTO;
const CLAVE_ADMIN = process.env.ADMIN_CLAVE_INICIAL;
let pruebas = 0;

function ok(condicion, mensaje) {
  if (!condicion) throw new Error(`FALLÓ: ${mensaje}`);
  pruebas++;
  console.log(`  ok ${mensaje}`);
}

const destino = (res) => new URL(res.headers.get('location') ?? '/', BASE).pathname;

class Cliente {
  cookies = new Map();
  async pedir(ruta, { metodo = 'GET', json, form } = {}) {
    const headers = { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') };
    if (json !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`${BASE}${ruta}`, {
      method: metodo,
      headers,
      redirect: 'manual',
      body: form ?? (json !== undefined ? JSON.stringify(json) : undefined),
    });
    for (const c of res.headers.getSetCookie()) {
      const [par] = c.split(';');
      const i = par.indexOf('=');
      const valor = par.slice(i + 1);
      if (valor) this.cookies.set(par.slice(0, i), valor);
      else this.cookies.delete(par.slice(0, i));
    }
    return res;
  }
  async datos(ruta, opciones) {
    const res = await this.pedir(ruta, opciones);
    const texto = await res.text();
    if (!res.ok) throw new Error(`${ruta} → ${res.status}: ${texto.slice(0, 300)}`);
    return texto ? JSON.parse(texto) : null;
  }
  async entrar(documento, clave, email) {
    await this.datos('/api/auth/login', { metodo: 'POST', json: { documento, clave } });
    if (email) {
      await this.datos('/api/auth/primer-ingreso', {
        metodo: 'POST',
        json: { claveNueva: `Nueva-Clave-${email.length}!x`, email },
      });
    }
  }
}

async function consolidado(programa = 'INGENIERIA DE SISTEMAS', periodo = '2026-2') {
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet('Consolidado');
  hoja.addRow([
    'PERIODO',
    'SEDE',
    'PROGRAMA',
    'SEMESTRE',
    'GRUPO',
    'ID.ESTUDIANTE',
    'ESTUDIANTE',
    'ID.DOCENTE',
    'DOCENTE',
    'UNIDAD DE FORMACIÓN',
  ]);
  const fila = (id, est, unidad, doc = 90000001, nomDoc = 'ROJAS MEJIA LUIS ANDRES') =>
    hoja.addRow([
      periodo,
      'SEDE-PRUEBA',
      programa,
      'PRIMER SEMESTRE',
      'A',
      id,
      est,
      doc,
      nomDoc,
      unidad,
    ]);
  fila(80000001, 'DE LA CRUZ PEREZ ANA LUCIA', 'RAZONAMIENTO LOGICO Y CUANTITATIVO');
  fila(80000002, 'PEÑA TORRES JUAN CAMILO', 'RAZONAMIENTO LOGICO Y CUANTITATIVO');
  fila(
    80000002,
    'PEÑA TORRES JUAN CAMILO',
    'ALGORÍTMOS Y PROGRAMACIÓN I',
    90000002,
    'VEGA SOLIS MARTA ELENA',
  );
  fila(80000003, 'SIN UNIDAD PRUEBA UNO', 'UNIDAD QUE NO EXISTE');
  hoja.addRow([
    '2026-2',
    'SEDE-PRUEBA',
    'INGENIERIA DE SISTEMAS',
    1,
    'A',
    80000004,
    'SIN DOCENTE PRUEBA DOS',
    '',
    '',
    'LECTURA CRÍTICA',
  ]);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

const itemsDe = (e) => e.secciones.flatMap((s) => s.grupos.flatMap((g) => g.items));

async function importar(admin) {
  const form = new FormData();
  form.append('archivo', new Blob([await consolidado()]), 'prueba.xlsx');
  const v = await admin.datos('/api/importaciones/consolidado/previsualizar', {
    metodo: 'POST',
    form,
  });
  await admin.datos(`/api/importaciones/${v.importacionId}/aplicar`, { metodo: 'POST' });
  return v;
}

async function main() {
  console.log('Acceso');
  ok((await fetch(`${BASE}/api/salud`)).ok, 'la API y la base de datos responden');
  const anon = await new Cliente().pedir('/admin/panel');
  ok(anon.status === 307 && destino(anon) === '/login', 'sin sesión redirige a /login');
  ok((await new Cliente().pedir('/api/usuarios')).status === 401, 'la API exige sesión');

  const admin = new Cliente();
  await admin.datos('/api/auth/login', {
    metodo: 'POST',
    json: { documento: ADMIN, clave: CLAVE_ADMIN },
  });
  ok((await admin.pedir('/api/usuarios')).status === 403, 'el primer ingreso es obligatorio');
  const pagina = await admin.pedir('/admin/panel');
  ok(destino(pagina) === '/primer-ingreso', 'la web fuerza el primer ingreso');
  await admin.datos('/api/auth/primer-ingreso', {
    metodo: 'POST',
    json: { claveNueva: 'Admin-Prueba-2026!', email: 'admin@example.test' },
  });

  console.log('Currículo e importación');
  const unidades = await admin.datos('/api/curriculo/unidades');
  ok(unidades.length === 62, '62 unidades sembradas');
  const v = await importar(admin);
  ok(v.resumen.validas === 3, 'tres filas válidas');
  ok(v.errores.length === 2, 'dos filas con error reportadas');
  ok(v.resumen.unidadesSinEmparejar.length === 1, 'unidad sin emparejar detectada');
  await importar(admin);
  const cursos = await admin.datos('/api/cursos');
  ok(cursos.total === 2, 'importar dos veces no duplica cursos');
  ok(
    cursos.datos.every((c) => c.semestreOferta === 1),
    'el semestre en letras del consolidado se lee como número',
  );

  const periodo = (await admin.datos('/api/periodos')).find((p) => p.codigo === '2026-2');
  ok(periodo?.activo, 'el periodo importado queda activo');
  await admin.datos(`/api/periodos/${periodo.id}`, {
    metodo: 'PATCH',
    json: { apreciacionAbierta: true, alcanceAbierto: true },
  });

  console.log('Claves iniciales y aislamiento');
  const ana = new Cliente();
  await ana.entrar('80000001', '80000001 de la cruz', 'ana@example.test');
  const juan = new Cliente();
  await juan.entrar('80000002', '80000002peña', 'juan@example.test');
  const docente = new Cliente();
  await docente.entrar('90000001', '90000001luis', 'luis@example.test');
  const otraDocente = new Cliente();
  await otraDocente.entrar('90000002', '90000002MARTA', 'marta@example.test');

  const cursosAna = await ana.datos('/api/mis-cursos');
  const cursosJuan = await juan.datos('/api/mis-cursos');
  const cursosDoc = await docente.datos('/api/mis-cursos');
  ok(cursosAna.length === 1, 'la estudiante ve solo su curso');
  ok(cursosJuan.length === 2, 'el otro estudiante ve sus dos cursos');
  ok(cursosDoc.length === 1, 'el docente ve solo su curso');
  const ajeno = cursosJuan.find((c) => c.id !== cursosAna[0].id).id;
  ok(
    (await ana.pedir(`/api/encuestas/${ajeno}/alcance`)).status === 403,
    'estudiante no abre curso ajeno',
  );
  ok(
    (await docente.pedir(`/api/encuestas/${ajeno}/alcance`)).status === 403,
    'docente no abre curso ajeno',
  );
  ok((await ana.pedir('/api/usuarios')).status === 403, 'estudiante no entra a administración');
  ok(destino(await ana.pedir('/admin/panel')) === '/mis-encuestas', 'la web bloquea /admin');

  console.log('Encuestas');
  const id = cursosAna[0].id;
  const ap = await ana.datos(`/api/encuestas/${id}/apreciacion`);
  const itemsAp = itemsDe(ap);
  ok(itemsAp.length > 0 && /(^|\s)\p{L}+é(\s|$)/u.test(itemsAp[0].frase), 'apreciación en futuro');
  await ana.datos(`/api/encuestas/${id}/apreciacion/enviar`, {
    metodo: 'POST',
    json: {
      general: { acuerdoPedagogico: 1, integralidad: 4 },
      items: Object.fromEntries(itemsAp.map((i) => [i.id, { nivel: 3 }])),
    },
  });

  const al = await ana.datos(`/api/encuestas/${id}/alcance`);
  const crudo = JSON.stringify(al);
  ok(
    !crudo.includes('indiceCorrecta') && !crudo.includes('acierto'),
    'la respuesta correcta no sale del servidor',
  );
  const itemsAl = itemsDe(al);
  ok(
    itemsAl.every((i) => i.pregunta),
    'cada ítem de alcance tiene pregunta práctica',
  );
  const incompleta = await ana.pedir(`/api/encuestas/${id}/alcance/enviar`, {
    metodo: 'POST',
    json: { items: {} },
  });
  ok(incompleta.status === 422, 'una encuesta incompleta se rechaza');
  await ana.datos(`/api/encuestas/${id}/alcance/enviar`, {
    metodo: 'POST',
    json: {
      general: { integralidad: 5, efectividadEstrategias: 4 },
      items: Object.fromEntries(itemsAl.map((i) => [i.id, { nivel: 4, opcionElegida: 0 }])),
    },
  });

  const alDoc = await docente.datos(`/api/encuestas/${id}/alcance`);
  const itemsDoc = itemsDe(alDoc);
  const malo = Object.fromEntries(
    itemsDoc.map((i) => [i.id, { evaluados: 5, alcanzan: 9, opcionElegida: 0 }]),
  );
  ok(
    (
      await docente.pedir(`/api/encuestas/${id}/alcance/enviar`, {
        metodo: 'POST',
        json: { items: malo },
      })
    ).status === 422,
    'alcanzan no puede superar evaluados',
  );
  const estrategias = alDoc.estrategiasCatalogo;
  await docente.datos(`/api/encuestas/${id}/alcance/enviar`, {
    metodo: 'POST',
    json: {
      general: { evaluados: 10, retroalimentacionRa: 1 },
      items: Object.fromEntries(
        itemsDoc.map((i) => [
          i.id,
          { evaluados: 10, alcanzan: 8, opcionElegida: 0, instrumento: 'Rúbrica' },
        ]),
      ),
      estrategias: [
        ...estrategias.filter((e) => e.tipo === 'DIDACTICA').slice(0, 3),
        ...estrategias.filter((e) => e.tipo === 'ACTIVA').slice(0, 1),
      ].map((e) => e.id),
      recomendaciones: ['Más práctica de laboratorio'],
    },
  });

  console.log('Resultados y exportes');
  const tabla = await admin.datos('/api/resultados/alcance');
  const fila = tabla.filas.find((f) => f.docentes.respuestas === 1);
  ok(fila?.docentes.logro === 80, 'logro docente calculado (80 %)');
  ok(fila?.estudiantes.nivel === 4, 'nivel percibido calculado');
  ok(typeof fila?.estudiantes.aciertos === 'number', 'aciertos calculados');
  const plan = await admin.datos('/api/plan-mejoramiento');
  ok(plan.caracteristicas.length === 3, 'plan con las características 18–24');
  ok(
    (await admin.datos('/api/resultados/panel')).alcance.enviadas === 2,
    'panel con participación',
  );

  const xlsx = await admin.pedir('/api/reportes/matriz?rol=DOCENTE&momento=ALCANCE');
  const bytes = Buffer.from(await xlsx.arrayBuffer());
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(bytes);
  ok(
    xlsx.ok && libro.worksheets[0].rowCount === itemsDoc.length + 1,
    'Excel de profesores con una fila por ítem',
  );
  const pdf = await admin.pedir('/api/reportes/plan-mejoramiento.pdf');
  ok(
    pdf.ok &&
      Buffer.from(await pdf.arrayBuffer())
        .subarray(0, 4)
        .toString() === '%PDF',
    'PDF del plan',
  );

  console.log('Informes');
  const informes = await admin.datos('/api/informes');
  ok(informes.informes.length === 3, 'los tres informes tienen estadísticas');
  ok((await juan.pedir('/api/informes')).status === 403, 'un estudiante no accede a informes');
  for (const clave of ['021', '022', '023']) {
    const word = await admin.pedir(`/api/informes/${clave}/descargar?formato=docx`);
    const bw = Buffer.from(await word.arrayBuffer());
    const zip = await ExcelJSZip.loadAsync(bw);
    const xml = await zip.file('word/document.xml').async('string');
    ok(
      word.ok && !xml.includes('{{') && !xml.includes('w:highlight'),
      `Word ${clave} diligenciado`,
    );
    const pdf2 = await admin.pedir(`/api/informes/${clave}/descargar?formato=pdf`);
    ok(
      pdf2.ok &&
        Buffer.from(await pdf2.arrayBuffer())
          .subarray(0, 4)
          .toString() === '%PDF',
      `PDF ${clave}`,
    );
  }

  console.log('Gestión del currículo');
  const nueva = await admin.datos('/api/curriculo/unidades', {
    metodo: 'POST',
    json: { mallaId: unidades[0].mallaId, nombre: 'Unidad de prueba gestión', semestre: 3 },
  });
  ok(
    nueva.id === 63 && nueva.ciclo === 'TECNOLOGICO',
    'crear unidad nueva; su ciclo sale del semestre',
  );
  ok(
    (
      await admin.pedir('/api/curriculo/unidades', {
        metodo: 'POST',
        json: {
          mallaId: unidades[0].mallaId,
          nombre: 'UNIDAD DE PRUEBA GESTION',
          semestre: 3,
        },
      })
    ).status === 409,
    'no se duplica el nombre de una unidad',
  );
  const comp = await admin.datos(`/api/curriculo/unidades/${nueva.id}/competencias`, {
    metodo: 'POST',
    json: {
      codigo: 'CG99',
      tipo: 'ESPECIFICA',
      texto: 'Competencia creada en la prueba de gestión',
      tituloCorto: 'Prueba',
      capacidad: 'resolver problemas de prueba',
    },
  });
  ok(comp.tipo === 'GENERICA', 'el código CG manda sobre el tipo elegido');
  await admin.datos(`/api/curriculo/unidades/${nueva.id}/items`, {
    metodo: 'POST',
    json: {
      tipo: 'RA',
      competenciaUnidadId: comp.id,
      texto: 'Resultado de aprendizaje de prueba',
      capacidad: 'aplicar lo aprendido en la prueba',
    },
  });
  const obj = await admin.datos(`/api/curriculo/unidades/${nueva.id}/items`, {
    metodo: 'POST',
    json: {
      tipo: 'OBJETIVO',
      texto: 'Objetivo de la prueba de gestión',
      capacidad: 'explicar el objetivo de prueba',
    },
  });
  let det = await admin.datos(`/api/curriculo/unidades/${nueva.id}`);
  ok(
    det.items.filter((i) => i.activo).length === 2,
    'al agregar un RA la competencia deja de preguntarse completa',
  );
  await admin.datos(`/api/curriculo/items/${obj.id}`, { metodo: 'PUT', json: { activo: false } });
  det = await admin.datos(`/api/curriculo/unidades/${nueva.id}`);
  ok(
    det.items.length === 3 && det.items.filter((i) => i.activo).length === 1,
    'eliminar un ítem es borrado lógico',
  );
  await admin.datos(`/api/curriculo/competencias/${comp.id}`, {
    metodo: 'PUT',
    json: { activo: false },
  });
  const lista = await admin.datos('/api/curriculo/unidades');
  ok(
    lista.find((u) => u.id === nueva.id).conteo.genericas === 0,
    'los RA de una competencia eliminada no cuentan',
  );
  await admin.datos(`/api/curriculo/unidades/${nueva.id}`, {
    metodo: 'PATCH',
    json: { activo: false },
  });
  ok(
    (await admin.datos('/api/curriculo/unidades')).find((u) => u.id === nueva.id).activo === false,
    'eliminar una unidad es borrado lógico',
  );

  console.log('Gestión de cursos');
  const opc = await admin.datos('/api/cursos/opciones');
  ok(
    !opc.unidades.some((u) => u.id === nueva.id),
    'las unidades eliminadas no se ofrecen para cursos',
  );
  const docenteId = opc.docentes[0].id;
  const curso = await admin.datos('/api/cursos', {
    metodo: 'POST',
    json: {
      periodoId: periodo.id,
      unidadId: 1,
      docenteId,
      sede: 'SEDE-PRUEBA',
      programa: 'INGENIERIA DE SISTEMAS',
      grupo: 'z',
      semestreOferta: 1,
    },
  });
  ok(curso.grupo === 'Z', 'crear curso');
  ok(
    (
      await admin.pedir('/api/cursos', {
        metodo: 'POST',
        json: {
          periodoId: periodo.id,
          unidadId: 1,
          docenteId,
          sede: 'SEDE-PRUEBA',
          programa: 'INGENIERIA DE SISTEMAS',
          grupo: 'Z',
          semestreOferta: 1,
        },
      })
    ).status === 409,
    'no se duplica un curso',
  );
  await admin.datos(`/api/cursos/${curso.id}/inscripciones`, {
    metodo: 'POST',
    json: { documento: '80000001' },
  });
  ok(
    (await ana.datos('/api/mis-cursos')).some((c) => c.id === curso.id),
    'inscribir estudiante a un curso',
  );
  const panelAntes = await admin.datos('/api/resultados/panel');
  await admin.datos(`/api/cursos/${curso.id}`, { metodo: 'PATCH', json: { activo: false } });
  ok(
    !(await ana.datos('/api/mis-cursos')).some((c) => c.id === curso.id),
    'un curso inactivo desaparece para el estudiante',
  );
  ok(
    (await ana.pedir(`/api/encuestas/${curso.id}/apreciacion/enviar`, { metodo: 'POST', json: {} }))
      .status === 409,
    'un curso inactivo no recibe respuestas',
  );
  const panelDespues = await admin.datos('/api/resultados/panel');
  ok(panelDespues.cursos === panelAntes.cursos - 1, 'un curso inactivo no cuenta en el panel');
  await admin.datos(`/api/cursos/${curso.id}`, { metodo: 'PATCH', json: { activo: true } });
  const insc = await admin.datos(`/api/cursos/${curso.id}/inscripciones`);
  await admin.datos(`/api/cursos/${curso.id}/inscripciones/${insc[0].id}`, {
    metodo: 'PATCH',
    json: { activa: false },
  });
  ok(
    !(await ana.datos('/api/mis-cursos')).some((c) => c.id === curso.id),
    'retirar a un estudiante del curso',
  );
  ok(
    (
      await admin.pedir(`/api/cursos/${cursos.datos[0].id}`, {
        metodo: 'PATCH',
        json: { unidadId: 2 },
      })
    ).status === 409,
    'no se cambia la unidad de un curso con encuestas',
  );

  console.log('Estadísticas del panel');
  const est = panelDespues.estadisticas.momentos.ALCANCE;
  ok(
    est.estudiantes.esperadas ===
      est.estudiantes.enviadas + est.estudiantes.borrador + est.estudiantes.pendientes,
    'enviadas + borrador + pendientes = esperadas',
  );
  ok(
    est.personasEstudiantes.total ===
      est.personasEstudiantes.completaron +
        est.personasEstudiantes.parcial +
        est.personasEstudiantes.ninguna,
    'personas por estado suman el total',
  );
  ok(
    est.porSemestre.length > 0 && est.porSede.length > 0 && est.nivelesEstudiantes.length === 4,
    'participación por semestre, sede y niveles',
  );
  ok(panelDespues.estadisticas.ingreso.estudiantes.ingresaron >= 2, 'ingreso a la plataforma');

  console.log('Auditoría');
  const intentoMalo = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ documento: '80000002', clave: 'clave-equivocada' }),
  });
  ok(intentoMalo.status === 401, 'una contraseña equivocada se rechaza');
  const fallidos = await admin.datos('/api/auditoria?tipo=fallidos&q=80000002');
  ok(
    fallidos.datos[0]?.accion === 'LOGIN_FALLIDO' &&
      /Contraseña incorrecta/.test(fallidos.datos[0].detalle ?? ''),
    'el intento fallido queda en la auditoría',
  );
  const ingresos = await admin.datos('/api/auditoria?tipo=sesiones&q=DE%20LA%20CRUZ');
  ok(
    ingresos.datos.some((r) => r.accion === 'LOGIN' && r.usuario?.documento === '80000001'),
    'el buscador encuentra inicios de sesión por nombre',
  );
  ok(
    ingresos.datos.some((r) => r.accion === 'PRIMER_INGRESO'),
    'el primer ingreso queda registrado',
  );
  const cambios = await admin.datos('/api/auditoria?tipo=cambios');
  ok(
    cambios.total > 0 && cambios.datos.every((r) => r.entidad !== 'sesion'),
    'filtro de cambios de administración',
  );
  ok((await ana.pedir('/api/auditoria')).status === 403, 'solo el administrador ve la auditoría');

  console.log('Sesión');
  const sesion = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ documento: ADMIN, clave: 'Admin-Prueba-2026!' }),
  });
  const refresco = sesion.headers.getSetCookie().find((c) => c.startsWith('refresh='));
  ok(/Max-Age=900\b/i.test(refresco ?? ''), 'la sesión vence tras 15 minutos sin actividad');
  const viejo = ana.cookies.get('refresh');
  await ana.datos('/api/auth/refresh', { metodo: 'POST' });
  const robado = new Cliente();
  robado.cookies.set('refresh', viejo);
  ok(
    (await robado.pedir('/api/auth/refresh', { metodo: 'POST' })).status === 401,
    'reutilizar un token se detecta',
  );
  ok(
    (await ana.pedir('/api/auth/refresh', { metodo: 'POST' })).status === 401,
    'y revoca la sesión',
  );
  await admin.datos(`/api/periodos/${periodo.id}`, {
    metodo: 'PATCH',
    json: { alcanceAbierto: false },
  });
  ok(
    (await juan.pedir(`/api/encuestas/${ajeno}/alcance/enviar`, { metodo: 'POST', json: {} }))
      .status === 409,
    'momento cerrado no recibe respuestas',
  );

  console.log('Plan Operativo Anual (POA)');
  const datosPoa = {
    vigencia: 2025,
    fechaElaboracion: '2025-03-01',
    dependencia: 'Programa de prueba',
    areaFacultad: 'FICB',
    responsable: 'Responsable Ficticio',
    cargo: 'Director de programa',
  };
  const poa = await admin.datos('/api/poa', { metodo: 'POST', json: datosPoa });
  const otroPoa = await admin.pedir('/api/poa', { metodo: 'POST', json: datosPoa });
  ok(otroPoa.status === 409, 'no se permiten dos POA de la misma vigencia');
  ok((await docente.pedir('/api/poa')).status === 403, 'solo el administrador ve el POA');
  const actividadPoa = (n, actividad, meses, tipoIndicador) =>
    admin.datos(`/api/poa/${poa.id}/actividades`, {
      metodo: 'POST',
      json: {
        numero: n,
        ejePgr: 'Pilar 1: Excelencia Académica',
        actividad,
        tipoIndicador,
        indicadorActividad: '1 documento',
        responsableEjecucion: 'Dirección de Programa',
        meses,
        presupuesto: 1000000,
      },
    });
  await actividadPoa(1, 'Actividad de prueba temprana', [1, 2], 'LOGRO');
  await actividadPoa(2, 'Actividad de prueba tardía', [11, 12], 'GESTION');
  let detallePoa = await admin.datos(`/api/poa/${poa.id}`);
  ok(
    detallePoa.desempeno.estados.ATRASADA === 2 && detallePoa.desempeno.semaforo === 'CRITICO',
    'sin seguimiento al cierre de la vigencia todo queda atrasado',
  );
  const excelPoa = await admin.pedir(`/api/poa/${poa.id}/descargar?formato=xlsx`);
  const bytesPoa = Buffer.from(await excelPoa.arrayBuffer());
  const libroPoa = new ExcelJS.Workbook();
  await libroPoa.xlsx.load(bytesPoa);
  const hojaPoa = libroPoa.getWorksheet('POA 2025');
  ok(
    hojaPoa?.getCell('J12').value === 'Actividad de prueba temprana' &&
      hojaPoa.getCell('O12').value === 'X' &&
      hojaPoa.getCell('AB8').value === 2025,
    'el Excel sale en el formato F-PIN-001 diligenciado',
  );
  ok(!!libroPoa.getWorksheet('Seguimiento 2025'), 'el Excel incluye la hoja de seguimiento');
  const formPoa = new FormData();
  formPoa.append('archivo', new Blob([bytesPoa]), 'poa.xlsx');
  const reimportado = await admin.datos('/api/poa/importar', { metodo: 'POST', form: formPoa });
  ok(
    reimportado.actividades === 2 && reimportado.reemplazado,
    'el Excel F-PIN-001 se vuelve a importar',
  );
  detallePoa = await admin.datos(`/api/poa/${poa.id}`);
  const [temprana, tardia] = detallePoa.actividades;
  ok(
    temprana.tipoIndicador === 'LOGRO' &&
      tardia.meses.join() === '11,12' &&
      detallePoa.responsable === 'Responsable Ficticio',
    'la importación conserva tipo, meses e información básica',
  );
  const seguir = (a, mes, avance) =>
    admin.datos(`/api/poa/actividades/${a.id}/seguimiento/${mes}`, {
      metodo: 'PUT',
      json: { avance, logro: `Avance de prueba ${avance}`, evidencia: null, ejecutado: 250000 },
    });
  await seguir(temprana, 2, 100);
  await seguir(tardia, 11, 50);
  const corte = (await admin.datos(`/api/poa/${poa.id}?mes=11`)).desempeno;
  ok(
    corte.avance === 75 && corte.indice === 100 && corte.semaforo === 'SATISFACTORIO',
    'el desempeño compara el avance real con el programado al corte',
  );
  ok(
    corte.estados.CUMPLIDA === 1 && corte.estados.EN_CURSO === 1 && corte.ejecutado === 500000,
    'estados y presupuesto ejecutado del POA',
  );
  const formPoa2 = new FormData();
  formPoa2.append('archivo', new Blob([bytesPoa]), 'poa.xlsx');
  const pisar = await admin.pedir('/api/poa/importar', { metodo: 'POST', form: formPoa2 });
  ok(pisar.status === 409, 'la importación no borra un POA con seguimiento');
  const wordPoa = await admin.pedir(`/api/poa/${poa.id}/descargar?formato=docx&mes=11`);
  const zipPoa = await ExcelJSZip.loadAsync(Buffer.from(await wordPoa.arrayBuffer()));
  const docPoa = await zipPoa.file('word/document.xml').async('string');
  ok(
    docPoa.includes('INFORME DE SEGUIMIENTO Y DESEMPEÑO') &&
      docPoa.includes('Curva de avance acumulado') &&
      (await zipPoa.file('word/header1.xml').async('string')).includes('PLANEACIÓN INSTITUCIONAL'),
    'el informe Word del POA trae gráficos y el membrete',
  );
  const pdfPoa = await admin.pedir(`/api/poa/${poa.id}/descargar?formato=pdf`);
  ok(
    Buffer.from(await pdfPoa.arrayBuffer())
      .subarray(0, 5)
      .toString() === '%PDF-',
    'el informe PDF del POA se genera',
  );
  await admin.datos(`/api/poa/actividades/${tardia.id}`, {
    metodo: 'PUT',
    json: { activo: false },
  });
  detallePoa = await admin.datos(`/api/poa/${poa.id}`);
  ok(
    detallePoa.actividades.length === 1 && detallePoa.inactivas.length === 1,
    'una actividad inactiva sale del desempeño sin borrarse',
  );

  console.log('Agenda, hora cátedra y validación de informes');
  const idDe = async (documento) =>
    (await admin.datos(`/api/usuarios?q=${documento}`)).datos.find((u) => u.documento === documento)
      .id;
  const vincular = async (documento, vinculacion) =>
    admin.datos(`/api/usuarios/${await idDe(documento)}`, {
      metodo: 'PATCH',
      json: { vinculacion },
    });
  ok(
    (await ana.pedir('/api/mis-informes?tipo=AGENDA')).status === 403,
    'los estudiantes no tienen informes docentes',
  );
  const tiposAdmin = await Promise.all(
    ['AGENDA', 'EJECUCION', 'CATEDRA'].map((t) => admin.datos(`/api/mis-informes?tipo=${t}`)),
  );
  ok(
    tiposAdmin.every((r) => r.permitido),
    'el administrador ve todo: agenda, ejecución y hora cátedra',
  );
  const miosAgenda = await docente.datos('/api/mis-informes?tipo=AGENDA');
  ok(!miosAgenda.permitido, 'sin vinculación el docente no ve la agenda');
  await vincular('90000001', 'PLANTA');
  await vincular('90000002', 'CATEDRA');
  ok(
    (await docente.datos('/api/auth/yo')).vinculacion === 'PLANTA',
    'la vinculación llega al perfil para armar el menú',
  );
  const catedraAjena = await docente.pedir('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'CATEDRA', periodoId: periodo.id },
  });
  ok(catedraAjena.status === 403, 'un docente de planta no presenta informe de hora cátedra');
  const agenda = await docente.datos('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'AGENDA', periodoId: periodo.id },
  });
  const otraAgenda = await docente.pedir('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'AGENDA', periodoId: periodo.id },
  });
  ok(otraAgenda.status === 409, 'una sola agenda por docente y periodo');
  let detalleAgenda = await docente.datos(`/api/mis-informes/${agenda.id}`);
  ok(
    /Impartir las unidades de formación/.test(
      detalleAgenda.datos.actividades['dir-encuentro']?.descripcion ?? '',
    ),
    'la agenda nueva trae sus cursos en docencia directa',
  );
  const datosAgenda = {
    ...detalleAgenda.datos,
    dedicacion: 'TIEMPO_COMPLETO',
    escalafon: 'AUXILIAR',
    franjaHoraria: 'Nocturna',
    actividades: {
      ...detalleAgenda.datos.actividades,
      'dir-encuentro': { ...detalleAgenda.datos.actividades['dir-encuentro'], horas: 16 },
      'ind-preparacion': { horas: 8, descripcion: 'Preparar clases' },
      'inv-semillero': { horas: 4, descripcion: 'Semillero de prueba' },
    },
  };
  await docente.datos(`/api/mis-informes/${agenda.id}`, {
    metodo: 'PUT',
    json: { datos: datosAgenda },
  });
  ok(
    (await otraDocente.pedir(`/api/mis-informes/${agenda.id}`)).status === 404,
    'un docente no ve la agenda de otro',
  );
  const wordAgenda = await docente.pedir(`/api/mis-informes/${agenda.id}/descargar?formato=docx`);
  const zipAgenda = await ExcelJSZip.loadAsync(Buffer.from(await wordAgenda.arrayBuffer()));
  const xmlAgenda = await zipAgenda.file('word/document.xml').async('string');
  ok(
    xmlAgenda.includes('DATOS DE IDENTIFICACIÓN DEL PROFESOR') &&
      xmlAgenda.includes('ROJAS MEJIA LUIS ANDRES') &&
      xmlAgenda.includes('24 horas') &&
      (await zipAgenda.file('word/header1.xml').async('string')).includes('AGENDA'),
    'la agenda sale en Word con el formato F-DOC-056',
  );
  await docente.datos(`/api/mis-informes/${agenda.id}/entregar`, { metodo: 'POST' });
  const bloqueada = await docente.pedir(`/api/mis-informes/${agenda.id}`, {
    metodo: 'PUT',
    json: { datos: datosAgenda },
  });
  ok(bloqueada.status === 409, 'la agenda entregada queda bloqueada');
  const porRevisar = await admin.datos('/api/validacion-informes?estado=ENTREGADO');
  ok(
    porRevisar.datos.some((i) => i.id === agenda.id),
    'la agenda entregada aparece en validación',
  );
  const sinMotivo = await admin.pedir(`/api/validacion-informes/${agenda.id}/revisar`, {
    metodo: 'POST',
    json: { decision: 'AJUSTES', observacion: '' },
  });
  ok(sinMotivo.status === 400, 'pedir ajustes exige escribir cuáles');
  await admin.datos(`/api/validacion-informes/${agenda.id}/revisar`, {
    metodo: 'POST',
    json: { decision: 'AJUSTES', observacion: 'Ajustar horas de investigación.' },
  });
  detalleAgenda = await docente.datos(`/api/mis-informes/${agenda.id}`);
  ok(
    detalleAgenda.estado === 'AJUSTES' && detalleAgenda.observacion.includes('investigación'),
    'el docente ve los ajustes solicitados',
  );
  await docente.datos(`/api/mis-informes/${agenda.id}`, {
    metodo: 'PUT',
    json: { datos: datosAgenda },
  });
  await docente.datos(`/api/mis-informes/${agenda.id}/entregar`, { metodo: 'POST' });
  await admin.datos(`/api/validacion-informes/${agenda.id}/revisar`, {
    metodo: 'POST',
    json: { decision: 'APROBAR', observacion: 'Agenda aprobada sin novedad.' },
  });
  const aprobadaEditada = await docente.pedir(`/api/mis-informes/${agenda.id}`, {
    metodo: 'PUT',
    json: { datos: datosAgenda },
  });
  ok(aprobadaEditada.status === 409, 'la agenda aprobada no se puede modificar');
  const pdfAgenda = await admin.pedir(
    `/api/validacion-informes/${agenda.id}/descargar?formato=pdf`,
  );
  const cabeceraPdf = Buffer.from(await pdfAgenda.arrayBuffer())
    .subarray(0, 5)
    .toString();
  ok(cabeceraPdf === '%PDF-', 'el revisor descarga la agenda en PDF');
  const catedra = await otraDocente.datos('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'CATEDRA', periodoId: periodo.id },
  });
  const detalleCatedra = await otraDocente.datos(`/api/mis-informes/${catedra.id}`);
  await otraDocente.datos(`/api/mis-informes/${catedra.id}`, {
    metodo: 'PUT',
    json: {
      datos: {
        ...detalleCatedra.datos,
        unidad: 'BASE DE DATOS DE PRUEBA',
        desde: '2026-09-01',
        hasta: '2026-09-30',
        sesiones: [{ numero: 1, fecha: '2026-09-05', tema: 'Modelo relacional' }],
        horasOrientadas: 6,
        avancePeriodo: 33,
      },
    },
  });
  const wordCatedra = await otraDocente.pedir(
    `/api/mis-informes/${catedra.id}/descargar?formato=docx`,
  );
  const zipCatedra = await ExcelJSZip.loadAsync(Buffer.from(await wordCatedra.arrayBuffer()));
  const xmlCatedra = await zipCatedra.file('word/document.xml').async('string');
  ok(
    xmlCatedra.includes('BASE DE DATOS DE PRUEBA') &&
      xmlCatedra.includes('1 de septiembre de 2026') &&
      xmlCatedra.includes('Modelo relacional'),
    'el informe de hora cátedra sale en Word con el formato F-DOC-047',
  );
  await otraDocente.datos(`/api/mis-informes/${catedra.id}/entregar`, { metodo: 'POST' });
  const resumenValidacion = await admin.datos(
    `/api/validacion-informes/resumen?periodoId=${periodo.id}`,
  );
  ok(
    resumenValidacion.conteos.some(
      (c) => c.tipo === 'CATEDRA' && c.estado === 'ENTREGADO' && c.total === 1,
    ),
    'el resumen de validación cuenta los informes por tipo y estado',
  );

  console.log('Ejecución de la agenda (F-DOC-004)');
  const ejecucionAjena = await otraDocente.pedir('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'EJECUCION', periodoId: periodo.id, corte: 1 },
  });
  ok(ejecucionAjena.status === 403, 'hora cátedra no presenta ejecución de agenda');
  const corte1 = await docente.datos('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'EJECUCION', periodoId: periodo.id, corte: 1 },
  });
  const repetido = await docente.pedir('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'EJECUCION', periodoId: periodo.id, corte: 1 },
  });
  ok(repetido.status === 409, 'un informe de ejecución por corte');
  const ejec1 = await docente.datos(`/api/mis-informes/${corte1.id}`);
  ok(
    ejec1.datos.filas.some(
      (f) => f.actividad === 'dir-encuentro' && /Unidad de formación/.test(f.tarea),
    ) && ejec1.datos.filas.some((f) => f.actividad === 'inv-semillero' && f.horas === 4),
    'la ejecución parte de los cursos y de la agenda',
  );
  await docente.datos(`/api/mis-informes/${corte1.id}`, {
    metodo: 'PUT',
    json: {
      datos: {
        ...ejec1.datos,
        corte: 2,
        filas: ejec1.datos.filas.map((f) => ({ ...f, corte1: 40, meses: [8, 9] })),
      },
    },
  });
  const guardado1 = await docente.datos(`/api/mis-informes/${corte1.id}`);
  ok(
    guardado1.datos.corte === 1 && guardado1.datos.filas.every((f) => f.corte1 === 40),
    'el avance del corte se guarda y el corte no cambia',
  );
  await docente.datos(`/api/mis-informes/${corte1.id}/entregar`, { metodo: 'POST' });
  await admin.datos(`/api/validacion-informes/${corte1.id}/revisar`, {
    metodo: 'POST',
    json: { decision: 'APROBAR', observacion: '' },
  });
  const corte2 = await docente.datos('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'EJECUCION', periodoId: periodo.id, corte: 2 },
  });
  const ejec2 = await docente.datos(`/api/mis-informes/${corte2.id}`);
  ok(
    ejec2.datos.corte === 2 && ejec2.datos.filas.every((f) => f.corte1 === 40),
    'el corte 2 continúa con el avance del corte 1',
  );
  const excelEjec = await admin.pedir(
    `/api/validacion-informes/${corte1.id}/descargar?formato=xlsx`,
  );
  const libroEjec = new ExcelJS.Workbook();
  await libroEjec.xlsx.load(Buffer.from(await excelEjec.arrayBuffer()));
  const hojaEjec = libroEjec.getWorksheet('Seguimiento corte 1');
  ok(
    hojaEjec?.getCell('C7').value === 'ROJAS MEJIA LUIS ANDRES' &&
      hojaEjec.getCell('H12').value === 40 &&
      hojaEjec.getCell('X8').value !== null &&
      hojaEjec.getCell('J11').value === 'CUMPLIMIENTO 3 CORTE',
    'la ejecución sale en Excel con el formato F-DOC-004 y la fecha de aprobación',
  );
  const wordEjec = await docente.pedir(`/api/mis-informes/${corte2.id}/descargar?formato=docx`);
  const zipEjec = await ExcelJSZip.loadAsync(Buffer.from(await wordEjec.arrayBuffer()));
  const xmlEjec = await zipEjec.file('word/document.xml').async('string');
  ok(
    xmlEjec.includes('Cumplimiento por labor') &&
      xmlEjec.includes('Estado de las tareas') &&
      (await zipEjec.file('word/header1.xml').async('string')).includes('-004'),
    'la ejecución sale en Word con gráficos y el membrete F-DOC-004',
  );
  const csvEjec = await docente.pedir(`/api/mis-informes/${corte2.id}/descargar?formato=csv`);
  ok(csvEjec.status === 400, 'los formatos de descarga están limitados');
  const pdfEjec = await docente.pedir(`/api/mis-informes/${corte2.id}/descargar?formato=pdf`);
  const cabeceraEjec = Buffer.from(await pdfEjec.arrayBuffer())
    .subarray(0, 5)
    .toString();
  ok(cabeceraEjec === '%PDF-', 'la ejecución se descarga en PDF');
  await docente.datos(`/api/mis-informes/${corte2.id}`, {
    metodo: 'PUT',
    json: {
      datos: { ...ejec2.datos, filas: ejec2.datos.filas.map((f) => ({ ...f, corte2: 70 })) },
    },
  });
  const corte3 = await docente.datos('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'EJECUCION', periodoId: periodo.id, corte: 3 },
  });
  const ejec3 = await docente.datos(`/api/mis-informes/${corte3.id}`);
  ok(
    ejec3.datos.corte === 3 && ejec3.datos.filas.every((f) => f.corte2 === 70 && f.corte3 === null),
    'el corte 3 continúa con el avance del corte 2',
  );
  await docente.datos(`/api/mis-informes/${corte3.id}`, {
    metodo: 'PUT',
    json: {
      datos: { ...ejec3.datos, filas: ejec3.datos.filas.map((f) => ({ ...f, corte3: 95 })) },
    },
  });
  const excel3 = await docente.pedir(`/api/mis-informes/${corte3.id}/descargar?formato=xlsx`);
  const libro3 = new ExcelJS.Workbook();
  await libro3.xlsx.load(Buffer.from(await excel3.arrayBuffer()));
  const hoja3 = libro3.getWorksheet('Seguimiento corte 3');
  ok(
    hoja3?.getCell('I12').value === 70 && hoja3.getCell('J12').value === 95,
    'el cumplimiento del corte 3 sale en su columna del Excel',
  );

  console.log('Programador de clases (F-DOC-052)');
  const miosProg = await otraDocente.datos('/api/mis-informes?tipo=PROGRAMADOR');
  ok(miosProg.permitido, 'el programador de clases es para todos los docentes, también cátedra');
  const progDocente = await docente.datos('/api/mis-informes?tipo=PROGRAMADOR');
  const cursoProg = progDocente.cursos.find((c) => c.periodoId === periodo.id);
  const prog = await docente.datos('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'PROGRAMADOR', periodoId: periodo.id, cursoId: cursoProg.id },
  });
  const detalleProg = await docente.datos(`/api/mis-informes/${prog.id}`);
  ok(
    detalleProg.datos.unidad === cursoProg.unidad.nombre &&
      detalleProg.datos.grupo === cursoProg.grupo &&
      detalleProg.datos.semanas.length === 16,
    'el programador nuevo trae el curso y las 16 semanas',
  );
  const progRepetido = await docente.pedir('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'PROGRAMADOR', periodoId: periodo.id, cursoId: cursoProg.id },
  });
  ok(progRepetido.status === 409, 'un programador por curso');
  const progAjeno = await otraDocente.pedir('/api/mis-informes', {
    metodo: 'POST',
    json: { tipo: 'PROGRAMADOR', periodoId: periodo.id, cursoId: cursoProg.id },
  });
  ok(progAjeno.status === 400, 'no se crea el programador de un curso ajeno');
  await docente.datos(`/api/mis-informes/${prog.id}`, {
    metodo: 'PUT',
    json: {
      datos: {
        ...detalleProg.datos,
        horasSemana: 4,
        creditos: 3,
        objetivo: 'Formar en el modelado de datos de prueba.',
        semanas: detalleProg.datos.semanas.map((x, n) =>
          n === 0
            ? {
                ...x,
                contenidos: 'Presentación de la unidad de prueba',
                didacticas: 'Clase participativa',
                grupales: 'Conversatorio de expectativas',
                recursos: 'Diapositivas',
              }
            : x,
        ),
      },
    },
  });
  const wordProg = await docente.pedir(`/api/mis-informes/${prog.id}/descargar?formato=docx`);
  const zipProg = await ExcelJSZip.loadAsync(Buffer.from(await wordProg.arrayBuffer()));
  const xmlProg = await zipProg.file('word/document.xml').async('string');
  const cabProg = await zipProg.file('word/header1.xml').async('string');
  ok(
    xmlProg.includes('Presentación de la unidad de prueba') &&
      xmlProg.includes('w:orient="landscape"') &&
      cabProg.includes('PROGRAMADOR DE CLASES') &&
      cabProg.includes('-052'),
    'el programador sale en Word horizontal con el formato F-DOC-052',
  );
  const pdfProg = await docente.pedir(`/api/mis-informes/${prog.id}/descargar?formato=pdf`);
  ok(
    Buffer.from(await pdfProg.arrayBuffer())
      .subarray(0, 5)
      .toString() === '%PDF-',
    'el programador sale en PDF',
  );
  await docente.datos(`/api/mis-informes/${prog.id}/entregar`, { metodo: 'POST' });
  const resumenProg = await admin.datos(`/api/validacion-informes/resumen?periodoId=${periodo.id}`);
  ok(
    resumenProg.programadores?.entregados >= 1 &&
      resumenProg.programadores.cursos >= resumenProg.programadores.entregados,
    'la validación muestra cuántos cursos tienen su programador',
  );
  const listaProg = await admin.datos('/api/validacion-informes?tipo=PROGRAMADOR');
  ok(
    listaProg.datos.some((i) => i.id === prog.id && i.estado === 'ENTREGADO'),
    'el revisor ve el programador entregado',
  );

  console.log('Facultades y programas');
  const enviar = (c, ruta, json, metodo = 'POST') => c.pedir(ruta, { metodo, json });
  const crearDato = (ruta, json) => admin.datos(ruta, { metodo: 'POST', json });
  const arbol = await admin.datos('/api/facultades');
  const sistemas = arbol.facultades
    .flatMap((f) => f.programas)
    .find((p) => p.nombre === 'INGENIERIA DE SISTEMAS');
  ok(
    sistemas.estructura === 'PROPEDEUTICO' &&
      sistemas.ciclos.map((c) => `${c.desde}-${c.hasta}`).join() === '1-6,7-10' &&
      sistemas.ciclos[0].oferta.nombre === 'TECNOLOGIA EN DESARROLLO DE SOFTWARE' &&
      sistemas.conteo.unidades === 62,
    'Ingeniería de Sistemas por ciclos conserva su base de conocimiento',
  );
  ok(
    !arbol.facultades
      .flatMap((f) => f.programas)
      .some((p) => p.nombre === 'TECNOLOGIA EN DESARROLLO DE SOFTWARE'),
    'un ciclo no aparece como programa aparte',
  );
  const rutaSis = `/api/programas/${sistemas.id}`;
  const vinculadosEst = await admin.datos(`${rutaSis}/personas?rol=ESTUDIANTE`);
  ok(
    sistemas.conteo.docentes === 2 &&
      vinculadosEst.total === 2 &&
      vinculadosEst.datos.every((e) => e.semestre === 1),
    'importar el consolidado vincula docentes y estudiantes con su semestre',
  );
  const porCiclo = new FormData();
  porCiclo.append(
    'archivo',
    new Blob([await consolidado('Tecnología en Desarrollo de Software')]),
    'ciclo.xlsx',
  );
  const vistaCiclo = await admin.datos('/api/importaciones/consolidado/previsualizar', {
    metodo: 'POST',
    form: porCiclo,
  });
  ok(
    vistaCiclo.resumen.validas === 3 &&
      vistaCiclo.resumen.programas.join() === 'TECNOLOGIA EN DESARROLLO DE SOFTWARE',
    'los cursos de un ciclo usan la base de conocimiento de su programa',
  );
  const sinRegistrar = new FormData();
  sinRegistrar.append(
    'archivo',
    new Blob([await consolidado('PROGRAMA QUE NO EXISTE')]),
    'otro.xlsx',
  );
  const vistaOtro = await admin.datos('/api/importaciones/consolidado/previsualizar', {
    metodo: 'POST',
    form: sinRegistrar,
  });
  ok(
    vistaOtro.resumen.validas === 0 &&
      vistaOtro.resumen.programasSinRegistrar.join() === 'PROGRAMA QUE NO EXISTE',
    'un programa sin registrar no se importa ni se crea solo',
  );
  const facultad = await crearDato('/api/facultades', { nombre: 'Facultad de prueba' });
  ok(
    (await enviar(admin, '/api/facultades', { nombre: 'Facultad de prueba' })).status === 409,
    'no se duplica una facultad',
  );
  const completo = {
    nombre: 'Especialización de prueba',
    facultadId: facultad.id,
    nivel: 'POSGRADO',
    estructura: 'COMPLETO',
    semestres: 2,
    ciclos: [],
  };
  const posgrado = await crearDato('/api/programas', completo);
  ok(
    (await enviar(admin, '/api/programas', { ...completo, nombre: 'ESPECIALIZACION DE PRUEBA' }))
      .status === 409,
    'no se duplica un programa aunque cambien las tildes',
  );
  const porCiclos = {
    ...completo,
    nombre: 'Ingeniería de prueba',
    nivel: 'PREGRADO',
    estructura: 'PROPEDEUTICO',
    semestres: 10,
    ciclos: [
      { tipo: 'TECNICO', nombre: 'Técnica de prueba', desde: 1, hasta: 4 },
      { tipo: 'TECNOLOGICO', nombre: 'Tecnología de prueba', desde: 5, hasta: 7 },
      { tipo: 'PROFESIONAL', nombre: '', desde: 8, hasta: 10 },
    ],
  };
  const invalidos = await Promise.all(
    [
      { ...porCiclos, nivel: 'POSGRADO' },
      { ...porCiclos, ciclos: porCiclos.ciclos.slice(1) },
      { ...porCiclos, semestres: 9 },
      { ...porCiclos, estructura: 'COMPLETO' },
      {
        ...porCiclos,
        ciclos: porCiclos.ciclos.map((c, i) => (i === 1 ? { ...c, desde: 6 } : c)),
      },
    ].map((p) => enviar(admin, '/api/programas', p)),
  );
  ok(
    invalidos.every((r) => r.status === 400),
    'los ciclos deben ir en orden, ser de pregrado y cubrir todos los semestres',
  );
  const ingenieria = await crearDato('/api/programas', porCiclos);
  const deCiclos = await admin.datos('/api/cursos/opciones');
  const tecnica = deCiclos.programas.find((p) => p.nombre === 'TÉCNICA DE PRUEBA');
  ok(
    tecnica?.principalId === ingenieria.id,
    'cada ciclo se puede ofertar en cursos y apunta a su programa',
  );
  const mallasDe = (programaId) => admin.datos(`/api/mallas?programaId=${programaId}`);
  const [mallaPos] = await mallasDe(posgrado.id);
  const [mallaIng] = await mallasDe(ingenieria.id);
  ok(
    mallaPos.estado === 'VIGENTE' && mallaPos.semestres === 2 && mallaIng.ciclos.length === 3,
    'cada programa nace con la versión 1 de su malla vigente',
  );
  const unidadEn = (mallaId, semestre, nombre = 'Unidad propia del programa') =>
    enviar(admin, '/api/curriculo/unidades', { mallaId, nombre, semestre });
  ok((await unidadEn(mallaPos.id, 3)).status === 400, 'el semestre debe existir en el programa');
  const u1 = await (await unidadEn(mallaPos.id, 1)).json();
  const u2 = await (await unidadEn(mallaIng.id, 2)).json();
  ok(
    u1.ciclo === null && u2.ciclo === 'TECNICO' && (await unidadEn(mallaPos.id, 2)).status === 409,
    'cada programa tiene su propia base: el nombre se repite entre programas, no dentro de uno',
  );
  ok(
    (await admin.datos(`/api/curriculo/unidades?mallaId=${mallaPos.id}`)).length === 1 &&
      (await mallasDe(tecnica.id)).length === 0 &&
      (await enviar(admin, '/api/mallas', { programaId: tecnica.id, nombre: 'Malla de ciclo' }))
        .status === 404,
    'la malla es del programa, no del ciclo',
  );
  ok(
    (await enviar(admin, `/api/programas/${ingenieria.id}`, { ...completo, semestres: 1 }, 'PUT'))
      .status === 409,
    'no se recortan semestres que tienen unidades',
  );
  await admin.datos(`/api/programas/${ingenieria.id}`, {
    metodo: 'PUT',
    json: {
      ...porCiclos,
      ciclos: [
        { ...porCiclos.ciclos[0], nombre: 'Técnica renombrada', hasta: 1 },
        { ...porCiclos.ciclos[1], desde: 2 },
        porCiclos.ciclos[2],
      ],
    },
  });
  const renombrada = (await admin.datos('/api/cursos/opciones')).programas.find(
    (p) => p.id === tecnica.id,
  );
  ok(
    renombrada?.nombre === 'TÉCNICA RENOMBRADA' &&
      (await admin.datos(`/api/curriculo/unidades/${u2.id}`)).ciclo === 'TECNOLOGICO',
    'editar los ciclos conserva su oferta y reubica las unidades',
  );
  const cursoEn = (programa, unidadId) =>
    enviar(admin, '/api/cursos', {
      periodoId: periodo.id,
      unidadId,
      docenteId,
      sede: 'SEDE-PRUEBA',
      programa,
      grupo: 'P',
      semestreOferta: 1,
    });
  ok(
    (await cursoEn('ESPECIALIZACIÓN DE PRUEBA', 1)).status === 400 &&
      (await cursoEn('PROGRAMA QUE NO EXISTE', 1)).status === 404,
    'un curso solo usa unidades de su programa y no crea programas',
  );
  const planAntes = JSON.stringify(await admin.datos('/api/plan-mejoramiento'));
  const cursoPos = await (await cursoEn('ESPECIALIZACIÓN DE PRUEBA', u1.id)).json();
  const rutaPos = `/api/programas/${posgrado.id}/personas`;
  const docentesPos = await admin.datos(`${rutaPos}?rol=DOCENTE`);
  ok(
    docentesPos.datos.some((d) => d.id === docenteId),
    'asignar un curso vincula al docente',
  );
  const [panelBase, panelPos] = await Promise.all([
    admin.datos('/api/resultados/panel'),
    admin.datos(`/api/resultados/panel?programaId=${posgrado.id}`),
  ]);
  ok(
    panelPos.cursos === 1 &&
      panelBase.semestres.length === 10 &&
      JSON.stringify(await admin.datos('/api/plan-mejoramiento')) === planAntes,
    'los resultados de un programa no alteran los de otro',
  );
  ok(
    (await admin.datos('/api/resultados/programas'))[0].id === sistemas.id,
    'los resultados abren en el programa de la plataforma',
  );
  ok(
    (await admin.pedir(`${rutaPos}/${docenteId}`, { metodo: 'DELETE' })).status === 409,
    'no se desvincula a quien tiene cursos activos en el programa',
  );
  const candidatos = await admin.datos(
    `/api/programas/${posgrado.id}/candidatos?rol=ESTUDIANTE&q=${encodeURIComponent('ana cruz')}`,
  );
  ok(
    candidatos.length === 1 && candidatos[0].documento === '80000001',
    'la búsqueda para vincular encuentra por palabras del nombre',
  );
  const vincularEst = (documentos, semestre) =>
    admin.datos(rutaPos, {
      metodo: 'POST',
      json: { rol: 'ESTUDIANTE', documentos, semestre },
    });
  const lote1 = await vincularEst(['80000001', '80000002', '90000001'], 1);
  const lote2 = await vincularEst(['80000001'], 2);
  ok(
    lote1.vinculados === 2 &&
      lote1.noEncontrados.join() === '90000001' &&
      lote2.yaEstaban === 1 &&
      (await admin.datos(`${rutaPos}?rol=ESTUDIANTE&semestre=2`)).total === 1,
    'se vinculan varios estudiantes a la vez y un docente no entra como estudiante',
  );
  ok(
    (await enviar(admin, rutaPos, { rol: 'ESTUDIANTE', documentos: ['80000001'], semestre: 5 }))
      .status === 400,
    'el semestre del estudiante debe existir en el programa',
  );
  const idAna = await idDe('80000001');
  await admin.datos(`${rutaPos}/${idAna}`, { metodo: 'DELETE' });
  ok(
    (await admin.datos(`${rutaPos}?rol=ESTUDIANTE`)).total === 1 &&
      (await ana.datos('/api/mis-cursos')).length > 0,
    'desvincular no afecta la cuenta ni sus otros cursos',
  );
  ok(
    (await admin.pedir(`/api/programas/${posgrado.id}`, { metodo: 'DELETE' })).status === 409 &&
      (await admin.pedir(`/api/facultades/${facultad.id}`, { metodo: 'DELETE' })).status === 409 &&
      (await enviar(admin, `${rutaSis}/estado`, { activo: false }, 'PATCH')).status === 409,
    'no se elimina lo que tiene información ni se inactiva el programa base',
  );
  const vacio = await crearDato('/api/programas', {
    ...porCiclos,
    nombre: 'Programa vacío',
    ciclos: porCiclos.ciclos.map((c) => ({ ...c, nombre: c.nombre && `${c.nombre} dos` })),
  });
  await admin.datos(`/api/programas/${vacio.id}`, { metodo: 'DELETE' });
  ok(
    !(await admin.datos('/api/cursos/opciones')).programas.some((p) => /DOS$/.test(p.nombre)),
    'eliminar un programa vacío elimina también sus ciclos',
  );
  await admin.datos(`/api/cursos/${cursoPos.id}`, { metodo: 'PATCH', json: { activo: false } });
  ok(
    (await docente.pedir('/api/facultades')).status === 403,
    'solo el área administrativa ve las facultades',
  );

  console.log('Versiones de la malla curricular');
  const [v1] = await mallasDe(sistemas.id);
  const planV1 = JSON.stringify(await admin.datos('/api/plan-mejoramiento'));
  const panelV1 = JSON.stringify((await admin.datos('/api/resultados/panel')).semestres);
  ok(
    v1.version === 1 && v1.referencia && v1.materias === 62 && v1.desde === null,
    'las materias actuales son la versión 1 de la malla de Sistemas',
  );
  const { id: idV2 } = await crearDato('/api/mallas', {
    programaId: sistemas.id,
    nombre: 'Malla 2027',
    acto: 'Acuerdo de prueba',
    copiarDeId: v1.id,
  });
  const materiasDe = (mallaId) => admin.datos(`/api/curriculo/unidades?mallaId=${mallaId}`);
  const [matV1, matV2] = await Promise.all([materiasDe(v1.id), materiasDe(idV2)]);
  const activasV1 = matV1.filter((u) => u.activo);
  ok(
    matV2.length === activasV1.length &&
      matV2.every((u) => {
        const o = activasV1.find((x) => x.id === u.origenId);
        return (
          o?.nombre === u.nombre &&
          o.ciclo === u.ciclo &&
          JSON.stringify(o.conteo) === JSON.stringify(u.conteo)
        );
      }),
    'copiar una malla copia todas sus materias con su syllabus',
  );
  const copia = matV2.find((u) => u.origenId === 1);
  const [detV1, detV2] = await Promise.all([
    admin.datos('/api/curriculo/unidades/1'),
    admin.datos(`/api/curriculo/unidades/${copia.id}`),
  ]);
  const vivos = (d) => {
    const comp = new Map(d.competencias.map((c) => [c.id, c]));
    return d.items
      .filter(
        (i) =>
          i.activo && (!i.competenciaUnidadId || comp.get(i.competenciaUnidadId)?.activo !== false),
      )
      .map((i) =>
        [
          i.clave,
          comp.get(i.competenciaUnidadId)?.clave,
          i.preguntas
            .map((p) => p.nivel + p.enunciado + p.indiceCorrecta)
            .sort()
            .join(),
        ].join('|'),
      )
      .sort()
      .join('#');
  };
  ok(
    vivos(detV1) === vivos(detV2) &&
      detV2.items.every((i) => !detV1.items.some((x) => x.id === i.id)),
    'la copia tiene sus propias competencias, ítems y preguntas, bien enlazados',
  );
  await admin.datos(`/api/curriculo/items/${detV2.items[0].id}`, {
    metodo: 'PUT',
    json: { texto: 'Texto cambiado solo en la malla nueva' },
  });
  ok(
    !(await admin.datos('/api/curriculo/unidades/1')).items.some((i) =>
      /solo en la malla nueva/.test(i.texto),
    ),
    'editar el syllabus de una versión no cambia la otra',
  );
  const opcionesBorrador = await admin.datos('/api/cursos/opciones');
  ok(
    !opcionesBorrador.unidades.some((u) => u.malla.id === idV2) &&
      (await cursoEn('INGENIERIA DE SISTEMAS', copia.id)).status === 400,
    'una malla en borrador no se usa en cursos',
  );
  ok(
    JSON.stringify(await admin.datos('/api/plan-mejoramiento')) === planV1 &&
      JSON.stringify((await admin.datos('/api/resultados/panel')).semestres) === panelV1,
    'un borrador no cambia los indicadores',
  );
  // Cambios de la versión 2: retira una materia, mueve otra y agrega una.
  // (No las del consolidado de prueba, que deben seguir en las dos versiones.)
  const [quitada, movida] = matV2.filter(
    (u) => u.semestre === 1 && u.id !== copia.id && !/^Algoritmos/.test(u.nombre),
  );
  const parche = (u, json) =>
    admin.datos(`/api/curriculo/unidades/${u.id}`, { metodo: 'PATCH', json });
  await parche(quitada, { activo: false });
  await parche(movida, { semestre: 2, creditos: 3, nombre: 'Materia renombrada' });
  ok(
    (await unidadEn(idV2, 1, 'Inteligencia artificial')).status === 409,
    'no se repite una materia dentro de la misma malla',
  );
  const agregada = await (await unidadEn(idV2, 1, 'Materia nueva de prueba')).json();
  const dif = await admin.datos(`/api/mallas/${idV2}/comparar?con=${v1.id}`);
  ok(
    dif.nuevas.map((m) => m.nombre).join() === 'Materia nueva de prueba' &&
      dif.retiradas.map((m) => m.nombre).join() === quitada.nombre &&
      dif.cambian.length === 1 &&
      dif.cambian[0].antes.nombre === movida.nombre &&
      dif.cambian[0].despues.semestre === 2 &&
      dif.iguales === activasV1.length - 2,
    'comparar versiones muestra materias nuevas, retiradas y cambiadas (aunque se renombren)',
  );
  ok(
    (await enviar(admin, `/api/mallas/${idV2}`, { nombre: 'Malla 2027', semestres: 9 }, 'PUT'))
      .status === 400 &&
      (
        await enviar(
          admin,
          `/api/mallas/${idV2}`,
          {
            nombre: 'Malla 2027',
            semestres: 9,
            ciclos: [
              { tipo: 'TECNOLOGICO', desde: 1, hasta: 5 },
              { tipo: 'PROFESIONAL', desde: 6, hasta: 9 },
            ],
          },
          'PUT',
        )
      ).status === 409,
    'los ciclos de la malla cubren sus semestres y no se recortan semestres con materias',
  );
  ok(
    (await enviar(admin, `/api/mallas/${idV2}/vigencia`, { desde: '2027', aplicacion: 'TODOS' }))
      .status === 400 &&
      (await enviar(admin, `/api/mallas/${v1.id}/cerrar`, { hasta: '2026-2' })).status === 409,
    'la vigencia pide un periodo y siempre queda una malla vigente',
  );
  // Por cohortes desde 2026-2 (el periodo activo): solo el semestre 1 pasa a la versión 2.
  await admin.datos(`/api/mallas/${idV2}/vigencia`, {
    metodo: 'POST',
    json: { desde: '2026-2', aplicacion: 'COHORTES' },
  });
  const trasVigencia = await mallasDe(sistemas.id);
  ok(
    trasVigencia.filter((m) => m.estado === 'VIGENTE').length === 2 &&
      trasVigencia.find((m) => m.id === idV2).referencia &&
      trasVigencia.find((m) => m.id === v1.id).estudiantes === 2,
    'en transición conviven dos mallas y los estudiantes actuales conservan la suya',
  );
  const previa = async (periodo) => {
    const form = new FormData();
    form.append(
      'archivo',
      new Blob([await consolidado('INGENIERIA DE SISTEMAS', periodo)]),
      'malla.xlsx',
    );
    const x = await admin.datos('/api/importaciones/consolidado/previsualizar', {
      metodo: 'POST',
      form,
    });
    return x.resumen.mallas.map((m) => m.malla).join();
  };
  ok(
    (await previa('2026-1')) === v1.nombre && (await previa('2027-1')) === 'Malla 2027',
    'el consolidado usa la malla que rige la materia en su periodo',
  );
  const planV2 = await admin.datos('/api/plan-mejoramiento');
  const semestresV2 = (await admin.datos('/api/resultados/panel')).semestres;
  ok(
    planV2.caracteristicas.length > 0 && semestresV2.length === 10,
    'con dos mallas los resultados siguen teniendo un solo plan por semestre',
  );
  ok(
    (await cursoEn('TECNOLOGIA EN DESARROLLO DE SOFTWARE', agregada.id)).status === 201,
    'una malla vigente se usa en cursos, también desde un ciclo',
  );
  // Un estudiante nuevo de semestre 1 queda en la versión 2; uno de semestre 5, en la 1.
  const rutaPersonasSis = `${rutaSis}/personas`;
  const { id: idNuevo } = await crearDato('/api/usuarios', {
    documento: '80000021',
    nombreCompleto: 'PRUEBA COHORTE NUEVA',
    rolSistemaId: (await admin.datos('/api/usuarios/opciones')).find(
      (x) => x.clave === 'ESTUDIANTE',
    ).id,
  }).then(async () => ({ id: await idDe('80000021') }));
  await admin.datos(rutaPersonasSis, {
    metodo: 'POST',
    json: { rol: 'ESTUDIANTE', documentos: ['80000021'], semestre: 1 },
  });
  const mallaDe = async (id) =>
    (await admin.datos(`${rutaPersonasSis}?rol=ESTUDIANTE&tamano=100`)).datos.find(
      (x) => x.id === id,
    ).malla?.nombre;
  const alIngresar = await mallaDe(idNuevo);
  await admin.datos(`${rutaPersonasSis}/${idNuevo}`, {
    metodo: 'PATCH',
    json: { mallaId: v1.id },
  });
  ok(
    alIngresar === 'Malla 2027' && (await mallaDe(idNuevo)) === v1.nombre,
    'al estudiante nuevo se le asigna la malla de su cohorte y se puede homologar a otra',
  );
  ok(
    (await enviar(admin, `${rutaPersonasSis}/${idNuevo}`, { mallaId: mallaPos.id }, 'PATCH'))
      .status === 400,
    'la malla del estudiante debe ser de su programa',
  );
  // Para todos: los estudiantes pasan a la versión 2 y la 1 se puede cerrar.
  await admin.datos(`/api/mallas/${idV2}/vigencia`, {
    metodo: 'POST',
    json: { desde: '2027-1', aplicacion: 'TODOS' },
  });
  ok(
    (await mallasDe(sistemas.id)).find((m) => m.id === v1.id).estudiantes === 0 &&
      (await mallaDe(idNuevo)) === 'Malla 2027',
    'al aplicarla a todos, los estudiantes pasan a la nueva malla',
  );
  ok(
    (await enviar(admin, `/api/mallas/${v1.id}/cerrar`, { hasta: '2026-1' })).status === 409,
    'no se cierra una malla antes de un periodo en el que tiene cursos',
  );
  ok(
    (await enviar(admin, `/api/mallas/${v1.id}/cerrar`, { hasta: '2031-2' })).status === 400,
    'no se cierra una malla a la que aún le quedan periodos por regir',
  );
  await admin.datos(`/api/mallas/${v1.id}/cerrar`, { metodo: 'POST', json: { hasta: '2026-2' } });
  const cerradaBloquea = await Promise.all([
    enviar(admin, '/api/curriculo/unidades/1', { semestre: 2 }, 'PATCH'),
    enviar(admin, `/api/curriculo/items/${detV1.items[0].id}`, { texto: 'No debe' }, 'PUT'),
    enviar(admin, '/api/curriculo/unidades/1/restaurar', {}),
    unidadEn(v1.id, 1, 'Materia en malla cerrada'),
    enviar(admin, `/api/mallas/${v1.id}`, { nombre: 'Otro nombre', semestres: 10 }, 'PUT'),
  ]);
  ok(
    cerradaBloquea.every((x) => x.status === 409) &&
      (await cursoEn('INGENIERIA DE SISTEMAS', 2)).status === 400,
    'una malla cerrada es de solo lectura y no admite cursos nuevos',
  );
  ok(
    (await ana.datos('/api/mis-cursos')).length > 0 &&
      (await admin.datos('/api/resultados/apreciacion')).filas.length > 0 &&
      (await previa('2026-2')) === v1.nombre,
    'cerrar una malla conserva sus cursos, resultados y la reimportación de sus periodos',
  );
  await admin.datos(`/api/mallas/${v1.id}/reabrir`, { metodo: 'POST' });
  ok(
    (await mallasDe(sistemas.id)).find((m) => m.id === v1.id).estado === 'VIGENTE',
    'una malla cerrada se puede reabrir',
  );
  const { id: idV3 } = await crearDato('/api/mallas', {
    programaId: sistemas.id,
    nombre: 'Borrador para eliminar',
    copiarDeId: v1.id,
  });
  const { id: idVacia } = await crearDato('/api/mallas', {
    programaId: sistemas.id,
    nombre: 'Malla vacía',
  });
  ok(
    (
      await enviar(admin, `/api/mallas/${idVacia}/vigencia`, {
        desde: '2030-1',
        aplicacion: 'TODOS',
      })
    ).status === 409,
    'una malla sin materias no se pone en vigencia',
  );
  const borrar = (id) => admin.pedir(`/api/mallas/${id}`, { metodo: 'DELETE' });
  ok(
    (await borrar(idV3)).ok &&
      (await borrar(idVacia)).ok &&
      (await borrar(idV2)).status === 409 &&
      (await materiasDe(idV3)).length === 0,
    'solo se eliminan borradores, con todas sus materias',
  );
  ok(
    (
      await enviar(
        admin,
        `/api/programas/${sistemas.id}`,
        { ...completo, nombre: 'INGENIERIA DE SISTEMAS', nivel: 'PREGRADO', semestres: 10 },
        'PUT',
      )
    ).status === 409,
    'con varias versiones no se agregan ni quitan ciclos del programa',
  );

  console.log('Usuarios, roles y permisos (RBAC y ABAC)');
  const roles = await admin.datos('/api/roles');
  ok(
    ['ADMINISTRADOR', 'DOCENTE', 'ESTUDIANTE'].every((c) => roles.some((r) => r.clave === c)),
    'existen los roles fijos del sistema',
  );
  const rolGestor = await admin.datos('/api/roles', {
    metodo: 'POST',
    json: {
      nombre: 'Gestor de cuentas de prueba',
      permisos: ['usuarios.ver', 'usuarios.estado'],
    },
  });
  const opcionesRol = await admin.datos('/api/usuarios/opciones');
  const idRol = (clave) => opcionesRol.find((r) => r.clave === clave)?.id;
  await admin.datos('/api/usuarios', {
    metodo: 'POST',
    json: {
      documento: '70000077',
      nombreCompleto: 'PRUEBA GESTOR ANA',
      rolSistemaId: rolGestor.id,
    },
  });
  const gestor = new Cliente();
  await gestor.entrar('70000077', '70000077prueba', 'gestor@example.test');
  const yoGestor = await gestor.datos('/api/auth/yo');
  ok(
    yoGestor.permisos.length === 2 && yoGestor.rolNombre === 'Gestor de cuentas de prueba',
    'el perfil trae el rol y solo sus permisos',
  );
  ok((await gestor.pedir('/api/usuarios')).status === 200, 'RBAC: puede ver usuarios');
  ok((await gestor.pedir('/api/cursos')).status === 403, 'RBAC: sin permiso no ve cursos');
  ok((await gestor.pedir('/api/roles')).status === 403, 'RBAC: sin permiso no gestiona roles');
  const catalogoPermisos = await admin.datos('/api/roles/permisos');
  ok(
    [
      'Seguimiento RAE',
      'Plan Operativo Anual',
      'Gestión docente',
      'Gestión académica',
      'Administración',
    ].every((c) => catalogoPermisos.some((x) => x.componente === c)) &&
      catalogoPermisos.some((c) => c.modulos.some((m) => m.clave === 'validacion')),
    'la matriz de permisos incluye todos los componentes y módulos',
  );
  const claveVieja = await admin.pedir('/api/roles', {
    metodo: 'POST',
    json: { nombre: 'Rol con clave anterior', permisos: ['poa.gestionar'] },
  });
  ok(claveVieja.status === 400, 'los permisos usan la matriz módulo y acción');
  const rolLectorPoa = await admin.datos('/api/roles', {
    metodo: 'POST',
    json: { nombre: 'Consulta del POA de prueba', permisos: ['poa.ver'] },
  });
  await admin.datos('/api/usuarios', {
    metodo: 'POST',
    json: {
      documento: '70000078',
      nombreCompleto: 'PRUEBA LECTOR POA',
      rolSistemaId: rolLectorPoa.id,
    },
  });
  const lectorPoa = new Cliente();
  await lectorPoa.entrar('70000078', '70000078prueba', 'lector@example.test');
  ok((await lectorPoa.pedir('/api/poa')).status === 200, 'RBAC: con «ver» consulta el POA');
  const poaSinCrear = await lectorPoa.pedir('/api/poa', {
    metodo: 'POST',
    json: { anio: 2031, nombre: 'POA no permitido' },
  });
  ok(poaSinCrear.status === 403, 'RBAC: sin «crear» no crea planes del POA');
  const rolFacultades = await admin.datos('/api/roles', {
    metodo: 'POST',
    json: { nombre: 'Consulta de facultades', permisos: ['facultades.ver'] },
  });
  await admin.datos('/api/usuarios', {
    metodo: 'POST',
    json: {
      documento: '70000079',
      nombreCompleto: 'PRUEBA LECTOR FACULTADES',
      rolSistemaId: rolFacultades.id,
    },
  });
  const rolMallas = await admin.datos('/api/roles', {
    metodo: 'POST',
    json: {
      nombre: 'Edición de mallas',
      permisos: ['curriculo.ver', 'curriculo.crear', 'curriculo.editar'],
    },
  });
  await admin.datos('/api/usuarios', {
    metodo: 'POST',
    json: {
      documento: '70000080',
      nombreCompleto: 'PRUEBA EDITOR MALLAS',
      rolSistemaId: rolMallas.id,
    },
  });
  const editorMallas = new Cliente();
  await editorMallas.entrar('70000080', '70000080prueba', 'mallas@example.test');
  ok(
    (await editorMallas.pedir(`/api/mallas?programaId=${sistemas.id}`)).status === 200 &&
      (
        await enviar(editorMallas, `/api/mallas/${idV2}/vigencia`, {
          desde: '2028-1',
          aplicacion: 'TODOS',
        })
      ).status === 403 &&
      (await editorMallas.pedir(`/api/mallas/${idV2}`, { metodo: 'DELETE' })).status === 403,
    'RBAC: editar mallas no permite ponerlas en vigencia ni eliminarlas',
  );
  const lectorFac = new Cliente();
  await lectorFac.entrar('70000079', '70000079prueba', 'lectorfac@example.test');
  ok(
    (await lectorFac.pedir(`${rutaSis}/personas?rol=DOCENTE`)).status === 200 &&
      (await lectorFac.pedir(`${rutaSis}/candidatos?rol=DOCENTE&q=luis`)).status === 403 &&
      (await enviar(lectorFac, `${rutaSis}/personas`, { rol: 'DOCENTE', documentos: ['90000001'] }))
        .status === 403,
    'RBAC: sin «vincular» consulta las personas pero no las vincula',
  );
  const crearSinPermiso = await gestor.pedir('/api/usuarios', {
    metodo: 'POST',
    json: {
      documento: '80000098',
      nombreCompleto: 'NADIE NADA',
      rolSistemaId: idRol('ESTUDIANTE'),
    },
  });
  ok(crearSinPermiso.status === 403, 'RBAC: sin permiso no crea usuarios');
  const idJuan = await idDe('80000002');
  const idAdmin = await idDe(ADMIN);
  const idGestor = await idDe('70000077');
  const lote = await gestor.datos('/api/usuarios/estado', {
    metodo: 'PATCH',
    json: { ids: [idJuan, idAdmin, idGestor], activo: false },
  });
  ok(
    lote.actualizados === 1 &&
      lote.omitidos.some((o) => o.id === idAdmin && /administrativas/.test(o.motivo)) &&
      lote.omitidos.some((o) => o.id === idGestor && /propia cuenta/.test(o.motivo)),
    'ABAC: el masivo omite la propia cuenta y las administrativas, con motivo',
  );
  const reactivar = await gestor.datos('/api/usuarios/estado', {
    metodo: 'PATCH',
    json: { ids: [idJuan], activo: true },
  });
  ok(reactivar.actualizados === 1, 'activación masiva');
  const editarSinPermiso = await gestor.pedir(`/api/usuarios/${idJuan}`, {
    metodo: 'PATCH',
    json: { nombreCompleto: 'OTRO NOMBRE' },
  });
  ok(editarSinPermiso.status === 403, 'RBAC: activar no permite editar datos');
  const autoInactivar = await admin.pedir(`/api/usuarios/${idAdmin}`, {
    metodo: 'PATCH',
    json: { activo: false },
  });
  ok(autoInactivar.status === 403, 'ABAC: nadie inactiva su propia cuenta');
  const editarAdministrador = await admin.pedir(`/api/roles/${idRol('ADMINISTRADOR')}`, {
    metodo: 'PATCH',
    json: { permisos: ['usuarios.ver'] },
  });
  ok(editarAdministrador.status === 403, 'los roles del sistema no se modifican');
  const cambioTipo = await admin.pedir(`/api/usuarios/${await idDe('90000001')}`, {
    metodo: 'PATCH',
    json: { rolSistemaId: idRol('ESTUDIANTE') },
  });
  ok(cambioTipo.status === 409, 'ABAC: una cuenta con cursos no cambia de tipo');
  const borrarConDatos = await admin.pedir(`/api/usuarios/${await idDe('90000001')}`, {
    metodo: 'DELETE',
  });
  ok(borrarConDatos.status === 409, 'ABAC: una cuenta con información no se elimina');
  const temporal = await admin.datos('/api/usuarios', {
    metodo: 'POST',
    json: {
      documento: '80000097',
      nombreCompleto: 'TEMPORAL BORRAR LUZ',
      rolSistemaId: idRol('ESTUDIANTE'),
    },
  });
  ok(
    (await admin.pedir(`/api/usuarios/${temporal.id}`, { metodo: 'DELETE' })).status === 200,
    'una cuenta sin información se elimina',
  );
  ok(
    (await admin.pedir(`/api/roles/${rolGestor.id}`, { metodo: 'DELETE' })).status === 409,
    'un rol con usuarios no se elimina',
  );
  await admin.datos(`/api/roles/${rolGestor.id}`, {
    metodo: 'PATCH',
    json: { permisos: ['usuarios.ver'] },
  });
  ok(
    (
      await gestor.pedir('/api/usuarios/estado', {
        metodo: 'PATCH',
        json: { ids: [idJuan], activo: true },
      })
    ).status === 403,
    'RBAC: quitar un permiso al rol se aplica a sus usuarios',
  );

  console.log('Límite de intentos');
  const intentar = (clave) =>
    fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ documento: '90000002', clave }),
    });
  const respuestas = [];
  for (let i = 0; i < 5; i++) respuestas.push(await intentar('clave-equivocada'));
  ok(
    respuestas.every((r) => r.status === 401),
    'cinco intentos fallidos se rechazan',
  );
  const quinto = await respuestas[4].json();
  ok(/máximo de intentos/.test(quinto.message), 'el quinto intento avisa del bloqueo');
  const bloqueado = await intentar('Nueva-Clave-18!x');
  ok(bloqueado.status === 429, 'tras 5 fallos se bloquea aunque la clave sea correcta');
  ok(
    /Vuelve a intentarlo en 1[45] minutos/.test((await bloqueado.json()).message),
    'el bloqueo indica los minutos de espera',
  );
  console.log(`\nTodo correcto: ${pruebas} comprobaciones.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
