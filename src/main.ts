import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './styles/main.css'
import './styles/minimal.css'
import './styles/lighting.css'
import './styles/desktop-shell.css'
import './styles/folder-background.css'
import './styles/launcher-sidebar.css'

const app = createApp(App)
app.use(createPinia())
app.mount('#app')
