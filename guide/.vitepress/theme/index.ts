// The default theme with one addition: the trademark line under every page. The default theme's own footer
// is not shown on a page with a sidebar, which is every page here.
import { h } from "vue";
import DefaultTheme from "vitepress/theme";
import "./custom.css";

const DISCLAIMER = "NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.";

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, { "doc-after": () => h("p", { class: "trademark-line" }, DISCLAIMER) })
};
