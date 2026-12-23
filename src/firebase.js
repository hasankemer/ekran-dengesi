import { initializeApp } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: "AIzaSyDPJXS8ukf25IbYeVBHWki78B7PL8FkyOM",
  authDomain: "ekran-dengesi.firebaseapp.com",
  projectId: "ekran-dengesi",
  storageBucket: "ekran-dengesi.firebasestorage.app",
  messagingSenderId: "758071541575",
  appId: "1:758071541575:web:e855a56df5fd7f2d39d662",
  measurementId: "G-Z5V9W0FTKC"
}

const app = initializeApp(firebaseConfig)
export const db = getFirestore(app)
