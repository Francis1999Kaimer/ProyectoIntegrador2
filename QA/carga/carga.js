// Prueba de carga de la API con k6: 20 usuarios virtuales durante 30 segundos.
// Uso: k6 run -e API_URL=http://127.0.0.1:3000 -e TOKEN=<token de una cuenta de prueba> carga/carga.js
import http from 'k6/http'
import { check, sleep } from 'k6'

export const options = {
  vus: 20,
  duration: '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],     // menos de 1 % de errores
    http_req_duration: ['p(95)<800'],   // 95 % de respuestas en menos de 800 ms
  },
}

const API = __ENV.API_URL
const headers = { Authorization: `Bearer ${__ENV.TOKEN}`, 'ngrok-skip-browser-warning': '1' }

export default function () {
  check(http.get(`${API}/health`, { headers }), { 'health 200': r => r.status === 200 })
  check(http.get(`${API}/auth/me`, { headers }), { 'perfil 200': r => r.status === 200 })
  check(http.get(`${API}/projects?limit=25&offset=0`, { headers }), { 'proyectos 200': r => r.status === 200 })
  sleep(1)
}
