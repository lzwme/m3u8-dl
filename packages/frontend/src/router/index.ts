import { createRouter, createWebHistory } from 'vue-router';
import About from '@/views/About.vue';
import Completed from '@/views/Completed.vue';
import Config from '@/views/Config.vue';
import Conversion from '@/views/Conversion.vue';
import Download from '@/views/Download.vue';
import Search from '@/views/Search.vue';
import Subscriptions from '@/views/Subscriptions.vue';
import WebBrowser from '@/views/WebBrowser.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      redirect: '/page/download',
    },
    {
      path: '/page/download',
      name: 'download',
      component: Download,
    },
    {
      path: '/page/search',
      name: 'search',
      component: Search,
    },
    {
      path: '/page/web-browser',
      name: 'web-browser',
      component: WebBrowser,
    },
    {
      path: '/page/completed',
      name: 'completed',
      component: Completed,
    },
    {
      path: '/page/subscriptions',
      name: 'subscriptions',
      component: Subscriptions,
    },
    {
      path: '/page/conversion',
      name: 'conversion',
      component: Conversion,
    },
    {
      path: '/page/config',
      name: 'config',
      component: Config,
    },
    {
      path: '/page/about',
      name: 'about',
      component: About,
    },
  ],
  scrollBehavior(_to, _from, savedPosition) {
    if (savedPosition?.top) return savedPosition;

    return { top: 0, left: 0, behavior: 'smooth' };
  },
});

export default router;
