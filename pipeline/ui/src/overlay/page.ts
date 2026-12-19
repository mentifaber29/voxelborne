/* The overlay page alone (ov1): /overlay on the control service, a transparent
   page for a recorder (OBS's browser source) or a headless browser that renders
   a video's overlay frame by frame. See OverlayPage.svelte for its parameters. */
import { mount } from "svelte";
import OverlayPage from "./OverlayPage.svelte";

export default mount(OverlayPage, { target: document.body });
