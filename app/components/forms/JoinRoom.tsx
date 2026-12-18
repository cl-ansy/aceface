import { useState } from "react";

export default function JoinRoom() {
  const [roomId, setRoomId] = useState("");

  const handleSubmit = (e: React.SyntheticEvent) => {
    e.nativeEvent.preventDefault();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-base font-base shadow-base flex w-min items-center
        border-2 border-black"
      role="form"
    >
      <input
        className="rounded-base w-[30ch] p-[10px] outline-hidden"
        type="text"
        name="roomId"
        id="roomId"
        placeholder="Enter Room ID"
        value={roomId}
        onChange={(e) => {
          setRoomId(e.target.value);
        }}
      />
      <button
        className="bg-main rounded-e-[5px] border-l-2 border-black p-[10px]
          px-5"
        type="submit"
        aria-label="Join"
      >
        Join
      </button>
    </form>
  );
}
