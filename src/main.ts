/**
 * main.ts — Vue 3 application entry point
 *
 * Creates the Vue app with vue-router and mounts it on #app.
 * The existing app.js + index.html pipeline remains fully functional;
 * this file is the new entry point for the migrated Vue build.
 *
 * @since 0.12.12-alpha
 */
import { createApp } from 'vue';
import App from './App.vue';
import router from './router';
import { startNavigationHistoryRecording } from './composables/useNavigationHistory.js';

// Record visited places for the whole session, not only while the History
// view is open (tracking runs on Home).
startNavigationHistoryRecording();

const app = createApp(App);
app.use(router);

// Only mount if the target element exists
const mountEl = document.getElementById('app');
if (mountEl) {
  app.mount(mountEl);
}

export { app, router };
