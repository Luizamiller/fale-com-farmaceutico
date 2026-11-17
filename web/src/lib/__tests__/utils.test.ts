import { espera, iniciais, reais } from "../utils";

test("tempo de espera legível na fila", () => {
  expect(espera(0)).toBe("agora");
  expect(espera(14)).toBe("14 min");
  expect(espera(130)).toBe("2 h");
  expect(espera(60 * 50)).toBe("2 d");
});

test("formatação", () => {
  expect(reais(14.9)).toBe("R$ 14,90");
  expect(iniciais("Helena Duarte")).toBe("HD");
});
