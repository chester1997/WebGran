import { describe, it, expect } from "vitest";
import {
  episodeNumber,
  sortByEpisode,
  buildSeasonImport,
  sortBySeason,
  seasonList,
  folderPath,
  folderAndDescendants,
  childFolders,
  cleanSeason,
  type FolderNode,
} from "@/lib/videos/seasons";

describe("Temporadas: número do episódio no nome", () => {
  it("entende os formatos mais comuns", () => {
    expect(episodeNumber("Amor em Seul EP01")).toBe(1);
    expect(episodeNumber("Amor em Seul - Ep. 12")).toBe(12);
    expect(episodeNumber("Episódio 7 - O reencontro")).toBe(7);
    expect(episodeNumber("Serie S01E05")).toBe(5);
    expect(episodeNumber("T2E03 final")).toBe(3);
    expect(episodeNumber("Capítulo 9")).toBe(9);
    expect(episodeNumber("Rainha - 08")).toBe(8);
    expect(episodeNumber("Rose e a corrente")).toBeNull();
  });

  it("ordena EP2 antes de EP10 e deixa os sem número no fim", () => {
    const list = [{ title: "EP10" }, { title: "Extra" }, { title: "EP2" }, { title: "EP1" }];
    expect(sortByEpisode(list).map((v) => v.title)).toEqual(["EP1", "EP2", "EP10", "Extra"]);
  });
});

describe("Temporadas: pastas", () => {
  const folders: FolderNode[] = [
    { id: "dor", parentId: null, name: "Doramas", position: 0 },
    { id: "serie", parentId: "dor", name: "Amor em Seul", position: 0 },
    { id: "t10", parentId: "serie", name: "Temporada 10", position: 0 },
    { id: "t2", parentId: "serie", name: "Temporada 2", position: 0 },
    { id: "t1", parentId: "serie", name: "Temporada 1", position: 0 },
  ];

  it("caminho, subpastas e ordem natural das pastas", () => {
    expect(folderPath(folders, "t2").map((f) => f.name)).toEqual(["Doramas", "Amor em Seul", "Temporada 2"]);
    expect(Array.from(folderAndDescendants(folders, "dor")).sort()).toEqual(["dor", "serie", "t1", "t10", "t2"]);
    expect(childFolders(folders, "serie").map((f) => f.name)).toEqual(["Temporada 1", "Temporada 2", "Temporada 10"]);
  });

  it("importar a pasta da série: cada subpasta vira uma temporada, episódios em ordem", () => {
    const videos = [
      { id: "a2", title: "EP02", folderId: "t1" },
      { id: "a1", title: "EP01", folderId: "t1" },
      { id: "b1", title: "EP01", folderId: "t2" },
      { id: "x", title: "Outro", folderId: "dor" },
    ];
    expect(buildSeasonImport(folders, videos, "serie")).toEqual([
      { videoId: "a1", season: 1 },
      { videoId: "a2", season: 1 },
      { videoId: "b1", season: 2 },
    ]);
    // Começando na 3ª
    expect(buildSeasonImport(folders, videos, "serie", 3).map((p) => p.season)).toEqual([3, 3, 4]);
    // Pasta sem subpastas = uma temporada só
    expect(buildSeasonImport(folders, videos, "t1")).toEqual([
      { videoId: "a1", season: 1 },
      { videoId: "a2", season: 1 },
    ]);
  });
});

describe("Temporadas: ordem dos episódios", () => {
  it("ordena por temporada e posição; sem temporada é a 1ª", () => {
    const eps = [
      { id: "s2e1", season: 2, position: 0 },
      { id: "s1e2", season: 1, position: 1 },
      { id: "s1e1", position: 0 },
    ];
    expect(sortBySeason(eps).map((e) => e.id)).toEqual(["s1e1", "s1e2", "s2e1"]);
    expect(seasonList(eps)).toEqual([1, 2]);
    expect(cleanSeason(0)).toBe(1);
    expect(cleanSeason("3")).toBe(3);
    expect(cleanSeason(999)).toBe(1);
  });
});

describe("Envio de pasta: caminho das subpastas", () => {
  it("a pasta de cada vídeo vem do caminho relativo do arquivo", () => {
    const dirOf = (rel: string) => rel.split("/").slice(0, -1).filter(Boolean);
    expect(dirOf("Amor em Seul/Temporada 1/EP01.mp4")).toEqual(["Amor em Seul", "Temporada 1"]);
    expect(dirOf("Filme.mp4")).toEqual([]);
  });
});
