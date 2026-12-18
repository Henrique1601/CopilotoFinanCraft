import assert from "node:assert/strict";
import { parseLocally, parseNaturalFinanceInputs } from "./parser";

async function runTests() {
  const base = "2026-12-18";

  const t1 = parseLocally("Gastei 45 reais no mercado", base);
  assert.equal(t1.amount, 45);
  assert.equal(t1.type, "expense");
  assert.equal(t1.category, "Alimentação");
  assert.equal(t1.occurredAt, "2026-12-18");

  const t2 = parseLocally("Paguei R$ 82,50 no Uber ontem", base);
  assert.equal(t2.amount, 82.5);
  assert.equal(t2.type, "expense");
  assert.equal(t2.category, "Transporte");
  assert.equal(t2.occurredAt, "2026-12-17");

  const t3 = parseLocally("Recebi 3500 de salário hoje", base);
  assert.equal(t3.amount, 3500);
  assert.equal(t3.type, "income");
  assert.equal(t3.category, "Salário");
  assert.equal(t3.occurredAt, "2026-12-18");

  const t4 = parseLocally("Assinatura Spotify 21,90 em 10/12", base);
  assert.equal(t4.amount, 21.9);
  assert.equal(t4.type, "expense");
  assert.equal(t4.category, "Assinaturas");
  assert.equal(t4.occurredAt, "2026-12-10");

  const t5 = await parseNaturalFinanceInputs(
    "Comprei tênis em 3x de 150",
    base
  );
  assert.equal(t5.length, 3);
  assert.equal(t5[0].amount, 150);
  assert.equal(t5[0].occurredAt, "2026-12-18");
  assert.equal(t5[1].occurredAt, "2027-01-18");
  assert.equal(t5[2].occurredAt, "2027-02-18");
  assert.ok(t5[2].description.endsWith("(3/3)"));

  console.log("Todos os testes do parser passaram (5/5).");
}

runTests();
