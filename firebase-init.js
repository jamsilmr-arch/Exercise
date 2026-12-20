// Firebase 공통 초기화: 모든 페이지에서 이 파일만 사용합니다.
const firebaseConfig = {
    apiKey: "AIzaSyAPF1e1n5jS6YALzl0bJDGmDvOH1jhSU_g",
    authDomain: "exercise-abddb.firebaseapp.com",
    projectId: "exercise-abddb",
    storageBucket: "exercise-abddb.firebasestorage.app",
    messagingSenderId: "887574653012",
    appId: "1:887574653012:web:deac9acecc61763d325c1",
    measurementId: "G-05SVZ9QPS9"
};

(function initFirebase() {
  window.auth = null;
  window.db = null;
  window.googleProvider = null;
  if (typeof firebase === 'undefined') {
    console.warn('Firebase SDK를 불러오지 못해 로컬 모드로 실행합니다.');
    return;
  }
  if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
  window.auth = firebase.auth();
  window.db = firebase.firestore();
  window.googleProvider = new firebase.auth.GoogleAuthProvider();
})();
