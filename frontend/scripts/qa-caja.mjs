// UI real con API simulada: no modifica datos reales.
import assert from "node:assert/strict";
export default async function (page, ui) {
  const deudas = ["Sin caja", "Cobro", "Pago", "Caja cerrada"].map(
    (nombre, i) => ({
      id: String(i),
      contraparte: nombre,
      tipo: i === 2 ? "SALIENTE" : "ENTRANTE",
      monto: 25,
      moneda: "USD",
      fecha: "2026-09-17",
      saldada: false,
      notas: "",
    }),
  );
  const movimientos = [];
  const pagos = [];
  let abierta = true;
  let consultasCaja = 0;
  let manuales = 0;
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let data;
    let status = 200;
    if (path.endsWith("/auth/me"))
      data = { id: "qa", username: "QA", nombreCompleto: "QA", rol: 5 };
    else if (path.endsWith("/caja/activa")) {
      consultasCaja++;
      data = abierta
        ? {
            id: "1",
            estado: "ABIERTA",
            saldoInicial: [{ moneda: "USD", saldo: 100 }],
          }
        : null;
    } else if (path.endsWith("/caja/sesiones")) data = [];
    else if (path.endsWith("/caja/1/movimientos")) data = movimientos;
    else if (path.endsWith("/saldada")) {
      const body = req.postDataJSON();
      pagos.push(body);
      const deuda = deudas.find((d) => path.endsWith(`/${d.id}/saldada`));
      if (body.registrarEnCaja && !abierta) {
        status = 400;
        data = {
          message: "Debes abrir tu caja para registrar el pago de la deuda",
        };
      } else {
        deuda.saldada = body.saldada;
        if (body.registrarEnCaja)
          movimientos.push({
            id: String(movimientos.length),
            tipo:
              deuda.tipo === "ENTRANTE" ? "INGRESO_MANUAL" : "EGRESO_MANUAL",
            monto: deuda.monto,
            moneda: deuda.moneda,
            metodoPago: body.metodoPago,
            concepto: deuda.contraparte,
            createdAt: new Date().toISOString(),
          });
        data = deuda;
      }
    } else if (path.endsWith("/deudas")) data = deudas;
    else if (path.endsWith("/caja/movimientos")) {
      manuales++;
      const body = req.postDataJSON();
      data = {
        ...body,
        id: "manual",
        tipo: body.tipo + "_MANUAL",
        createdAt: new Date().toISOString(),
      };
      movimientos.push(data);
    } else data = [];
    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });
  await page.goto("http://127.0.0.1:4200/caja");
  await page.getByRole("button", { name: "Nuevo Movimiento Manual" }).waitFor();
  const initial = await ui.snapshot();
  await page.getByRole("button", { name: "Deudas", exact: true }).click();
  const open = async (name) => {
    await page
      .getByRole("row")
      .filter({ has: page.getByText(name, { exact: true }) })
      .getByTitle("Marcar como saldada")
      .click();
    await page.getByRole("dialog").waitFor();
  };
  await open("Sin caja");
  assert.equal(
    await page.locator("#registrar-deuda-caja option:checked").innerText(),
    "No, solo marcar como pagada",
  );
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  assert.equal(pagos.length, 0);
  await open("Sin caja");
  await page
    .getByRole("button", { name: "Confirmar pago", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal(pagos[0].registrarEnCaja, false);
  assert.equal(manuales, 0);
  for (const [name, tipo] of [
    ["Cobro", "INGRESO_MANUAL"],
    ["Pago", "EGRESO_MANUAL"],
  ]) {
    await open(name);
    await page
      .getByLabel("Registrar en caja", { exact: true })
      .selectOption({ label: "Sí, registrar el pago en caja" });
    await page
      .getByLabel("Método de pago", { exact: true })
      .selectOption("TRANSFERENCIA");
    const antes = consultasCaja;
    await page
      .getByRole("button", { name: "Confirmar pago", exact: true })
      .click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.waitForFunction(
      () => !document.body.innerText.includes("Cargando estado de la caja..."),
    );
    assert.ok(consultasCaja > antes, "Debe refrescar caja");
    assert.equal(movimientos.at(-1).tipo, tipo);
    assert.equal(pagos.at(-1).metodoPago, "TRANSFERENCIA");
  }
  abierta = false;
  await open("Caja cerrada");
  await page
    .getByLabel("Registrar en caja", { exact: true })
    .selectOption({ label: "Sí, registrar el pago en caja" });
  await page
    .getByRole("button", { name: "Confirmar pago", exact: true })
    .click();
  await page
    .getByText("Debes abrir tu caja para registrar el pago de la deuda", {
      exact: true,
    })
    .waitFor();
  assert.equal(deudas[3].saldada, false);
  assert.equal(await page.getByRole("dialog").count(), 1);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  abierta = true;
  await page.getByRole("button", { name: "Caja", exact: true }).click();
  await page.getByRole("button", { name: "Nuevo Movimiento Manual" }).click();
  await page.locator('[formControlName="concepto"]').fill("Proveedor prueba");
  await page.locator('[formControlName="monto"]').fill("12.50");
  let aviso = "";
  page.once("dialog", async (dialog) => {
    aviso = dialog.message();
    await dialog.dismiss();
  });
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  assert.equal(manuales, 0);
  assert.match(aviso, /12,50 USD.*Proveedor prueba.*ingreso/s);
  page.once("dialog", async (dialog) => {
    await dialog.accept();
  });
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await page
    .getByRole("button", { name: "Registrar", exact: true })
    .waitFor({ state: "hidden" });
  assert.equal(manuales, 1);
  return {
    initial,
    passed: [
      "selector No por defecto",
      "cancelar pago sin petición",
      "pago sin caja",
      "ingreso y egreso con método",
      "refresco de caja",
      "error caja cerrada conserva modal",
      "cancelar movimiento sin POST",
      "aceptar movimiento crea un POST",
    ],
    final: await ui.snapshot({ full: true }),
  };
}
