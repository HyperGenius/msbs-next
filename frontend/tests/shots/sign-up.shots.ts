import { defineShots } from "../../tools/ui-shots/kit";

/** 入隊手続き（サインアップ）。最初の勢力選択だけを撮る。 */

defineShots({
  screen: "sign-up",
  title: "入隊手続き",
  api: {},
  states: [
    {
      id: "overview",
      title: "通常",
      path: "/sign-up",
      signedOut: true,
      ready: (page) => page.getByText("入隊手続き / ENLISTMENT"),
      fullPage: true,
    },
  ],
});
