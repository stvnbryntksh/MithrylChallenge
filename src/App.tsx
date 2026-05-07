import { MutationExplorer } from "./components/MutationExplorer";
import { ClaudeChat } from "./components/ClaudeChat";

export default function App() {
  return (
    <div className="flex min-h-screen w-full items-stretch max-[900px]:flex-col">
      <div className="mx-auto min-w-0 flex-1 max-w-[1200px] px-8 py-7 pb-12">
        <MutationExplorer />
      </div>
      <ClaudeChat />
    </div>
  );
}
