import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const config = window.POSTRES_ANTOJITOS_FIREBASE_CONFIG;
const requiredConfigKeys = ["apiKey", "authDomain", "projectId", "appId"];
if (!config || !requiredConfigKeys.every((key) => config[key]?.trim())) {
  throw new Error("Falta completar la configuración pública de Firebase Authentication.");
}

const app = getApps().length ? getApps()[0] : initializeApp(config);

export const auth = getAuth(app);
export { onAuthStateChanged, signInWithEmailAndPassword, signOut };
