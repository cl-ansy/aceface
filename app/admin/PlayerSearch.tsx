import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { FAILED_TEXT } from "@/lib/failureText";
import { request } from "@/session/request";

import { ADMIN_PATH, ADMIN_PLAYER_PARAM } from "../../apiContract.ts";
import type { AdminFound } from "../../apiContract.ts";

/** The id of the player with this id or email, or null. */
async function findPlayer(text: string): Promise<string | null> {
  const response = await request(`${ADMIN_PATH}/api/find`, {
    method: "POST",
    body: text,
  });
  if (response?.ok !== true) {
    throw new Error("The Worker didn't look for the player");
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the Worker's own answer
  return ((await response.json()) as AdminFound).playerId;
}

/** Opens a player's page by their id or email. */
export function PlayerSearch() {
  const [text, setText] = useState("");
  const [failure, setFailure] = useState<string | null>(null);

  async function find() {
    setFailure(null);
    try {
      const playerId = await findPlayer(text);
      if (playerId === null) {
        setFailure("No player has that id or email.");
      } else {
        location.href = `${ADMIN_PATH}?${ADMIN_PLAYER_PARAM}=${playerId}`;
      }
    } catch {
      setFailure(FAILED_TEXT);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void find();
      }}
    >
      <div className="flex items-center gap-2">
        <Input
          required
          aria-label="Player id or email"
          placeholder="Player id or email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="text-body-large font-sans font-medium"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" size="side">
          Find
        </Button>
      </div>
      {failure !== null && (
        <p role="alert" className="text-error mt-2">
          {failure}
        </p>
      )}
    </form>
  );
}
