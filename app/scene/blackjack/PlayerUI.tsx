import { ui } from "@/scene/blackjack/Blackjack";
import { HitButton } from "@/scene/blackjack/actions/Hit";
import { StandButton } from "@/scene/blackjack/actions/Stand";

export const PlayerUI = () => {
  return (
    <ui.In>
      <div className="flex space-x-3">
        <HitButton />
        <StandButton />
      </div>
    </ui.In>
  );
};
