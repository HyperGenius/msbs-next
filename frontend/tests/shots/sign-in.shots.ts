import { defineShots } from "../../tools/ui-shots/kit";

/** ログイン画面。 */

defineShots({
  screen: "sign-in",
  title: "ログイン",
  api: {},
  states: [
    {
      id: "overview",
      title: "通常",
      path: "/sign-in",
      signedOut: true,
      ready: (page) => page.getByText("SYSTEM LOGIN"),
      fullPage: true,
    },
  ],
});
