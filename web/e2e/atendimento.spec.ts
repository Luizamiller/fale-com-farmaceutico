import { expect, test, type Browser, type Page } from "@playwright/test";

async function entrarComo(browser: Browser, nome: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByRole("button", { name: new RegExp(nome) }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
  return page;
}

test("cliente faz triagem com consentimento; farmacêutico revisa rascunho de IA e responde", async ({ browser }) => {
  const cliente = await entrarComo(browser, "Ana Ribeiro");
  await cliente.getByRole("link", { name: /Falar com o farmacêutico/ }).click();
  await cliente.getByRole("button", { name: "Interação entre medicamentos" }).click();
  await cliente.getByRole("button", { name: "Continuar" }).click();
  await cliente.getByLabel("Conte o que está acontecendo").fill("Uso Marevan e estou com dor nas costas. Posso tomar ibuprofeno?");
  await cliente.getByRole("button", { name: "Continuar" }).click();
  await cliente.getByLabel("Medicamentos que você usa").fill("Marevan 5 mg");
  await cliente.keyboard.press("Enter");
  await cliente.getByRole("button", { name: "Continuar" }).click();
  await cliente.getByRole("button", { name: "Continuar" }).click();
  await expect(cliente.getByRole("alert")).toContainText("Marque os sinais");
  await cliente.getByLabel("Nenhum destes").check();
  await cliente.getByRole("button", { name: "Continuar" }).click();
  await cliente.getByRole("button", { name: "Enviar ao farmacêutico" }).click();
  await expect(cliente.getByRole("alert")).toContainText("consentimento");
  await cliente.getByLabel(/Concordo que o farmacêutico/).check();
  await cliente.getByRole("button", { name: "Enviar ao farmacêutico" }).click();
  await cliente.waitForURL(/\/c\/conversas\/\d+/);
  const cid = cliente.url().split("/").pop();

  const farma = await entrarComo(browser, "Helena Duarte");
  await farma.goto(`/f/${cid}`);
  await expect(farma.getByText("Checagem de interações")).toBeVisible();
  await expect(farma.getByText("grave", { exact: true }).first()).toBeVisible();
  await farma.screenshot({ path: "test-results/console-antes.png" });
  await farma.getByRole("button", { name: "Assumir atendimento" }).click();
  await farma.getByRole("button", { name: "Sugerir rascunho" }).click();
  await expect(farma.getByText("Rascunho para sua revisão")).toBeVisible();
  await farma.waitForTimeout(400);
  await farma.screenshot({ path: "test-results/console-rascunho.png" });

  // o cliente ainda não vê o rascunho
  await cliente.reload();
  await expect(cliente.getByText("Essa combinação pede cuidado")).toHaveCount(0);

  await farma.getByRole("button", { name: "Aprovar e enviar" }).click();
  await expect(farma.getByText("rascunho aprovado")).toBeVisible();
  await expect(cliente.getByText(/Essa combinação pede cuidado/)).toBeVisible({ timeout: 8000 });
  await cliente.waitForTimeout(400);
  await cliente.screenshot({ path: "test-results/cliente-chat.png" });

  // encerrar exige revisar o alerta grave
  await farma.getByRole("button", { name: "Marcar como revisado" }).first().click();
  await expect(farma.getByText(/Revisado por Helena/)).toBeVisible();
});

test("sinal de alerta mostra contatos de emergência antes de qualquer coisa", async ({ browser }) => {
  const cliente = await entrarComo(browser, "Ana Ribeiro");
  await cliente.goto("/c/nova");
  await cliente.getByRole("button", { name: "Efeitos colaterais" }).click();
  await cliente.getByRole("button", { name: "Continuar" }).click();
  await cliente.getByLabel("Conte o que está acontecendo").fill("Tomei um remédio novo e estou com o rosto inchando.");
  await cliente.getByRole("button", { name: "Continuar" }).click();
  await cliente.getByRole("button", { name: "Continuar" }).click();
  await cliente.getByLabel("Inchaço de lábios, língua ou garganta").check();
  await cliente.getByRole("button", { name: "Continuar" }).click();
  await expect(cliente.getByText("Isto pode ser uma emergência")).toBeVisible();
  await expect(cliente.getByRole("link", { name: /SAMU/ })).toHaveAttribute("href", "tel:192");
});

test("encarregada verifica a integridade da trilha de auditoria", async ({ browser }) => {
  const dpo = await entrarComo(browser, "Marina Lopes");
  await expect(dpo.getByRole("heading", { name: "Indicadores do atendimento" })).toBeVisible();
  await dpo.getByRole("button", { name: "Verificar integridade" }).click();
  await expect(dpo.getByRole("status")).toContainText("Cadeia íntegra");
  await dpo.screenshot({ path: "test-results/dpo.png", fullPage: true });
});
