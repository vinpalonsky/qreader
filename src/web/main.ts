import "@fontsource-variable/overpass";
import "@fontsource-variable/overpass-mono";
import { mount } from "svelte";
import App from "./App.svelte";
import "./theme.css";

mount(App, { target: document.getElementById("app")! });
