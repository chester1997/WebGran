import { describe, it, expect } from "vitest";
import { splitTitle } from "../split-title";

describe("nome do produto em linhas (Tema XDs)", () => {
  it("curto fica em uma linha", () => {
    expect(splitTitle("Tirei Nota Zero")).toEqual(["Tirei Nota Zero"]);
  });
  it("médio fica em duas linhas", () => {
    expect(splitTitle("A Loba Negra Rejeitada")).toHaveLength(2);
  });
  it("grande fica em três linhas, sem perder palavras", () => {
    const t = "Depois do Divórcio, Virei a Esposa XXL do Padrinho";
    const lines = splitTitle(t);
    expect(lines).toHaveLength(3);
    expect(lines.join(" ")).toBe(t);
  });
});
