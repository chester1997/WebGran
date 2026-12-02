import type { Metadata } from "next";
import CreateBotMiniApp from "./CreateBotMiniApp";

export const metadata: Metadata = {
  title: "Criar bot · WebGran",
  robots: { index: false, follow: false },
};

// Mini App do bot da plataforma: o vendedor cria o próprio bot pela tela nativa do Telegram.
export default function CreateBotPage() {
  return <CreateBotMiniApp />;
}
