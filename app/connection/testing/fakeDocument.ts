/** A page whose tab the test shows and hides. */
export class FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState = "visible";
}
