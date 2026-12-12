import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import AppIcon from './components/AppIcon.vue';
import { i18n } from './i18n';
import router from './router';
import './assets/styles/main.css';
import { initStats } from './utils/common';
import { registerIcons } from './utils/iconify';
import { initPwa } from './utils/pwa';

initPwa();
const app = createApp(App);
const pinia = createPinia();

registerIcons();
app.component('AppIcon', AppIcon);

app.use(pinia);
app.use(router);
app.use(i18n);

app.mount('#app');
initStats();
