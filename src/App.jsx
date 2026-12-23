Tamam, bundan sonra parça eklemek yerine **tüm `src/App.jsx` dosyasını tek seferde** veriyorum. Önceki turda eklediğim Admin/Öğretmen kullanıcı düzenleme modalı, Tosya Bilim ve Sanat Merkezi açılış notu, puanlama mantığı kartı, giriş sayısı (`loginCount`) ve sıralama tablosu, etkinlik bazlı süre/puanlama ve Firestore entegrasyonu bu tek dosyada birleştirildi.

GitHub'daki `hasankemer/ekran-dengesi` deposunda **`src/App.jsx`** dosyasını aç, tamamını sil ve aşağıdakini yapıştırıp **Commit changes** de:

```jsx
import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Smartphone,
  Trash2,
  Trophy,
  Tv,
  UserCheck,
  Users,
} from 'lucide-react';
import { db } from './firebase';

const DEFAULT_SETTINGS = {
  dailyTargetMin: 120,
  baseAttendancePoint: 15,
  targetBonusPoint: 20,
  penaltyPerExtraMin: 0.25,
  activityWeights: {
    game: -0.35,
    social: -0.3,
    youtube: -0.15,
    series: -0.15,
    study: 0.2,
    other: -0.1,
  },
  sleepFreeBonuses: {
    0: 0,
    15: 5,
    30: 10,
    45: 15,
  },
  alternativePointEach: 4,
  alternativeCap: 12,
};

const ACTIVITY_OPTIONS = [
  { key: 'youtube', label: 'YouTube / Video' },
  { key: 'social', label: 'Sosyal Medya' },
  { key: 'game', label: 'Oyun' },
  { key: 'series', label: 'Dizi / Film' },
  { key: 'study', label: 'Eğitim / Araştırma' },
  { key: 'other', label: 'Diğer' },
];

const ALTERNATIVE_OPTIONS = [
  'Kitap okuma',
  'Spor / Yürüyüş',
  'Aile sohbeti',
  'Resim / Müzik',
  'Erken uyku',
];

const MOOD_OPTIONS = [
  { value: 'dinç', label: '😊 Dinç' },
  { value: 'normal', label: '🙂 Normal' },
  { value: 'yorgun', label: '😴 Yorgun' },
  { value: 'dağınık', label: '😵‍💫 Dağınık' },
];

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLast7Days() {
  const list = [];
  for (let i = 6; i >= 0; i -= 1) {
    const dt = new Date();
    dt.setDate(dt.getDate() - i);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    list.push(`${y}-${m}-${d}`);
  }
  return list;
}

function formatDateTime(iso) {
  if (!iso) return 'Henüz yok';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Henüz yok';
  return dt.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function hashPassword(raw) {
  const text = String(raw ?? '').trim();
  const buf = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getLast4Digits(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '');
  return digits.slice(-4);
}

function calculateLogScoreAndFeedback(form, settings) {
  const tvMin = Math.max(0, Number(form.tvMin) || 0);
  const phoneMin = Math.max(0, Number(form.phoneMin) || 0);
  const tabletMin = Math.max(0, Number(form.tabletMin) || 0);
  const deviceTotalMin = tvMin + phoneMin + tabletMin;

  const activityMinutes = {};
  let activityTotalMin = 0;
  let activityScore = 0;

  for (const opt of ACTIVITY_OPTIONS) {
    const active = Boolean(form.selectedActivities?.[opt.key]);
    const mins = active ? Math.max(0, Number(form.activityMinutes?.[opt.key]) || 0) : 0;
    activityMinutes[opt.key] = mins;
    activityTotalMin += mins;
    const weight = settings.activityWeights?.[opt.key] ?? 0;
    activityScore += mins * weight;
  }

  const target = Math.max(30, Number(settings.dailyTargetMin) || 120);
  const extraMin = Math.max(0, deviceTotalMin - target);

  const baseAndTargetScore =
    (settings.baseAttendancePoint ?? 15) +
    (deviceTotalMin <= target ? (settings.targetBonusPoint ?? 20) : 0) -
    extraMin * (settings.penaltyPerExtraMin ?? 0.25);

  const sleepKey = Number(form.sleepScreenFreeMin) || 0;
  const sleepBonus = settings.sleepFreeBonuses?.[sleepKey] ?? 0;

  const altCount = Array.isArray(form.alternatives) ? form.alternatives.length : 0;
  const altBonus = Math.min(
    settings.alternativeCap ?? 12,
    altCount * (settings.alternativePointEach ?? 4)
  );

  const totalScore = Math.max(
    5,
    Math.round(baseAndTargetScore + activityScore + sleepBonus + altBonus)
  );

  const diff = Math.abs(deviceTotalMin - activityTotalMin);
  const consistencyWarning =
    activityTotalMin > 0 && diff > 30
      ? `Cihaz toplamı (${deviceTotalMin} dk) ile etkinlik toplamı (${activityTotalMin} dk) arasında ${diff} dk fark var.`
      : '';

  let feedbackText = '';
  if (deviceTotalMin <= target && sleepKey >= 30) {
    feedbackText =
      'Harika öz denetim! Hem hedef sürenin içinde kaldın hem de uyku öncesi ekransız zaman ayırdın.';
  } else if (deviceTotalMin <= target) {
    feedbackText =
      'Ekran süren hedefin altında. Yarın yatmadan en az 30 dakika önce ekranı kapatmayı deneyebilirsin.';
  } else {
    const topEntry = Object.entries(activityMinutes).sort((a, b) => b[1] - a[1])[0];
    const topLabel =
      ACTIVITY_OPTIONS.find((x) => x.key === topEntry?.[0])?.label || 'ekran';
    feedbackText = `Bugün hedefin ${extraMin} dk üzerine çıktın. En çok süre ${topLabel} tarafında; yarın ilk 15 dakikayı kısmak iyi bir başlangıç olur.`;
  }

  return {
    tvMin,
    phoneMin,
    tabletMin,
    deviceTotalMin,
    activityMinutes,
    activityTotalMin,
    totalScore,
    breakdown: {
      baseAndTarget: Math.round(baseAndTargetScore),
      activity: Math.round(activityScore),
      sleepBonus,
      altBonus,
    },
    consistencyWarning,
    feedbackText,
  };
}

function ScoringLogicCard({ settings }) {
  const weights = settings.activityWeights || DEFAULT_SETTINGS.activityWeights;
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
      <div className="flex items-center gap-2 font-semibold text-slate-900">
        <BookOpen className="w-4 h-4 text-emerald-600" />
        Puanlama Mantığı
      </div>
      <p className="text-xs text-slate-600 leading-relaxed">
        Amaç cezalandırmak değil, öz denetimi güçlendirmektir. Kayıt giren her öğrenci en az{' '}
        <strong>{settings.baseAttendancePoint ?? 15}</strong> katılım puanı alır; günlük{' '}
        <strong>{settings.dailyTargetMin ?? 120} dk</strong> hedefine uyduğunda{' '}
        <strong>+{settings.targetBonusPoint ?? 20}</strong> bonus kazanır.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <div className="font-medium text-slate-800 mb-1">Etkinlik Katsayıları (dk başına)</div>
          <ul className="space-y-0.5 text-slate-600">
            {ACTIVITY_OPTIONS.map((opt) => {
              const val = weights[opt.key] ?? 0;
              return (
                <li key={opt.key} className="flex justify-between">
                  <span>{opt.label}</span>
                  <span className={val >= 0 ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                    {val >= 0 ? `+${val}` : val}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div>
            <div className="font-medium text-slate-800">Uyku Öncesi Ekransız Geçiş</div>
            <div className="text-slate-600">15 dk: +5 • 30 dk: +10 • 45+ dk: +15</div>
          </div>
          <div>
            <div className="font-medium text-slate-800">Ekran Dışı Alternatifler</div>
            <div className="text-slate-600">
              Seçim başına +{settings.alternativePointEach ?? 4} (maks +{settings.alternativeCap ?? 12})
            </div>
          </div>
          <div>
            <div className="font-medium text-slate-800">Hedef Aşımı</div>
            <div className="text-slate-600">
              Hedef üstü her dk: -{settings.penaltyPerExtraMin ?? 0.25} (taban 5 puan korunur)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Login form
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Password change modal
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [pwError, setPwError] = useState('');

  // Admin: add teacher
  const [teacherForm, setTeacherForm] = useState({
    name: '',
    username: '',
    phone: '',
    branch: '',
  });

  // Teacher: add student
  const [studentForm, setStudentForm] = useState({
    name: '',
    username: '',
    phone: '',
    className: '',
  });

  // Admin & Teacher: edit user modal
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    username: '',
    phone: '',
    branch: '',
    className: '',
  });

  // Student: daily log form
  const todayStr = getTodayStr();
  const [logForm, setLogForm] = useState({
    tvMin: 0,
    phoneMin: 0,
    tabletMin: 0,
    selectedActivities: { youtube: true },
    activityMinutes: { youtube: 0 },
    sleepScreenFreeMin: 30,
    alternatives: [],
    mood: 'normal',
    note: '',
  });
  const [lastSavedResult, setLastSavedResult] = useState(null);

  // Seed admin & settings once if missing
  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const adminRef = doc(db, 'users', 'admin');
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          const adminHash = await hashPassword('admin');
          await setDoc(adminRef, {
            id: 'admin',
            name: 'Sistem Yöneticisi',
            username: 'admin',
            role: 'admin',
            phone: '',
            isActive: true,
            mustChangePassword: false,
            passwordChangedOnce: true,
            passwordHash: adminHash,
            loginCount: 0,
            lastLoginAt: null,
          });
        }

        const settingsRef = doc(db, 'settings', 'scoring');
        const settingsSnap = await getDoc(settingsRef);
        if (!settingsSnap.exists()) {
          await setDoc(settingsRef, DEFAULT_SETTINGS);
        }
      } catch (err) {
        if (active) {
          setAuthError(`Firestore bağlantı hatası: ${err.message}`);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  // Realtime listeners
  useEffect(() => {
    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      setUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const unsubLogs = onSnapshot(collection(db, 'screenLogs'), (snap) => {
      setLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const unsubSettings = onSnapshot(doc(db, 'settings', 'scoring'), (snap) => {
      if (snap.exists()) {
        setSettings({ ...DEFAULT_SETTINGS, ...snap.data() });
      }
    });
    return () => {
      unsubUsers();
      unsubLogs();
      unsubSettings();
    };
  }, []);

  const currentUser = useMemo(
    () => users.find((u) => u.id === currentUserId) || null,
    [users, currentUserId]
  );

  // Sync today's log into student form
  useEffect(() => {
    if (!currentUser || currentUser.role !== 'student') return;
    const docId = `${currentUser.id}_${todayStr}`;
    const existing = logs.find((l) => l.id === docId);
    if (existing) {
      const selectedActivities = {};
      for (const [k, v] of Object.entries(existing.activityMinutes || {})) {
        if (Number(v) > 0) selectedActivities[k] = true;
      }
      setLogForm({
        tvMin: existing.tvMin ?? 0,
        phoneMin: existing.phoneMin ?? 0,
        tabletMin: existing.tabletMin ?? 0,
        selectedActivities,
        activityMinutes: existing.activityMinutes || {},
        sleepScreenFreeMin: existing.sleepScreenFreeMin ?? 30,
        alternatives: existing.alternatives || [],
        mood: existing.mood || 'normal',
        note: existing.note || '',
      });
    }
  }, [currentUser, logs, todayStr]);

  async function handleLogin(e) {
    e.preventDefault();
    setAuthError('');
    setStatusMessage('');
    const uname = loginUsername.trim().toLowerCase();
    const candidate = users.find(
      (u) => (u.username || '').toLowerCase() === uname && u.isActive !== false
    );
    if (!candidate) {
      setAuthError('Kullanıcı bulunamadı veya hesap pasif.');
      return;
    }
    const inputHash = await hashPassword(loginPassword);
    const defaultLast4 = getLast4Digits(candidate.phone);
    const matchesHash = candidate.passwordHash && candidate.passwordHash === inputHash;
    const matchesInitialPhone =
      candidate.role !== 'admin' &&
      !candidate.passwordHash &&
      defaultLast4.length === 4 &&
      loginPassword.trim() === defaultLast4;

    if (!matchesHash && !matchesInitialPhone) {
      setAuthError('Kullanıcı adı veya parola hatalı.');
      return;
    }

    await updateDoc(doc(db, 'users', candidate.id), {
      loginCount: increment(1),
      lastLoginAt: new Date().toISOString(),
    });

    setCurrentUserId(candidate.id);
    setLoginPassword('');
    if (candidate.mustChangePassword) {
      setPwModalOpen(true);
    }
  }

  async function handlePasswordChange(e) {
    e.preventDefault();
    setPwError('');
    if (!currentUser) return;
    if (newPassword.trim().length < 4) {
      setPwError('Yeni parola en az 4 karakter olmalıdır.');
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setPwError('Parolalar birbiriyle eşleşmiyor.');
      return;
    }
    const hash = await hashPassword(newPassword);
    await updateDoc(doc(db, 'users', currentUser.id), {
      passwordHash: hash,
      mustChangePassword: false,
      passwordChangedOnce: true,
    });
    setNewPassword('');
    setNewPasswordConfirm('');
    setPwModalOpen(false);
    setStatusMessage('Parolanız güncellendi.');
  }

  async function handleAddTeacher(e) {
    e.preventDefault();
    const last4 = getLast4Digits(teacherForm.phone);
    if (last4.length !== 4) {
      setStatusMessage('Öğretmen için en az 4 haneli cep telefonu girin.');
      return;
    }
    const cleanUsername = teacherForm.username.trim().toLowerCase();
    if (users.some((u) => (u.username || '').toLowerCase() === cleanUsername)) {
      setStatusMessage('Bu kullanıcı adı zaten kullanımda.');
      return;
    }
    const id = `teacher_${Date.now()}`;
    const initialHash = await hashPassword(last4);
    await setDoc(doc(db, 'users', id), {
      id,
      name: teacherForm.name.trim(),
      username: cleanUsername,
      phone: teacherForm.phone.trim(),
      branch: teacherForm.branch.trim(),
      role: 'teacher',
      isActive: true,
      mustChangePassword: true,
      passwordChangedOnce: false,
      passwordHash: initialHash,
      loginCount: 0,
      lastLoginAt: null,
    });
    setTeacherForm({ name: '', username: '', phone: '', branch: '' });
    setStatusMessage('Öğretmen eklendi. İlk giriş parolası telefonun son 4 hanesidir.');
  }

  async function handleAddStudent(e) {
    e.preventDefault();
    if (!currentUser || currentUser.role !== 'teacher') return;
    const last4 = getLast4Digits(studentForm.phone);
    if (last4.length !== 4) {
      setStatusMessage('Öğrenci için en az 4 haneli cep telefonu girin.');
      return;
    }
    const cleanUsername = studentForm.username.trim().toLowerCase();
    if (users.some((u) => (u.username || '').toLowerCase() === cleanUsername)) {
      setStatusMessage('Bu kullanıcı adı zaten kullanımda.');
      return;
    }
    const id = `student_${Date.now()}`;
    const initialHash = await hashPassword(last4);
    await setDoc(doc(db, 'users', id), {
      id,
      name: studentForm.name.trim(),
      username: cleanUsername,
      phone: studentForm.phone.trim(),
      className: studentForm.className.trim(),
      teacherId: currentUser.id,
      role: 'student',
      isActive: true,
      mustChangePassword: true,
      passwordChangedOnce: false,
      passwordHash: initialHash,
      loginCount: 0,
      lastLoginAt: null,
    });
    setStudentForm({ name: '', username: '', phone: '', className: '' });
    setStatusMessage('Öğrenci eklendi. İlk giriş parolası telefonun son 4 hanesidir.');
  }

  function openEditModal(user) {
    setEditingUser(user);
    setEditForm({
      name: user.name || '',
      username: user.username || '',
      phone: user.phone || '',
      branch: user.branch || '',
      className: user.className || '',
    });
  }

  async function handleUpdateUser(e) {
    e.preventDefault();
    if (!editingUser || !currentUser) return;

    const isAdmin = currentUser.role === 'admin';
    const isTeacherOwner =
      currentUser.role === 'teacher' &&
      editingUser.role === 'student' &&
      editingUser.teacherId === currentUser.id;
    if (!isAdmin && !isTeacherOwner) return;

    const cleanUsername = editForm.username.trim().toLowerCase();
    const duplicate = users.find(
      (u) => u.id !== editingUser.id && (u.username || '').toLowerCase() === cleanUsername
    );
    if (duplicate) {
      setStatusMessage('Bu kullanıcı adı başka bir hesaba ait.');
      return;
    }

    const payload = {
      name: editForm.name.trim(),
      username: cleanUsername,
      phone: editForm.phone.trim(),
      ...(editingUser.role === 'teacher' ? { branch: editForm.branch.trim() } : {}),
      ...(editingUser.role === 'student' ? { className: editForm.className.trim() } : {}),
    };

    await updateDoc(doc(db, 'users', editingUser.id), payload);
    setEditingUser(null);
    setStatusMessage(`${payload.name} bilgileri güncellendi.`);
  }

  async function handleResetPasswordToPhone(user) {
    const last4 = getLast4Digits(user.phone);
    if (last4.length !== 4) {
      setStatusMessage('Kullanıcının kayıtlı telefon son 4 hanesi bulunamadı.');
      return;
    }
    const hash = await hashPassword(last4);
    await updateDoc(doc(db, 'users', user.id), {
      passwordHash: hash,
      mustChangePassword: true,
      passwordChangedOnce: false,
    });
    setStatusMessage(`${user.name} parolası telefon son 4 hanesine sıfırlandı.`);
  }

  async function handleToggleActive(user) {
    await updateDoc(doc(db, 'users', user.id), {
      isActive: user.isActive === false ? true : false,
    });
  }

  async function handleDeleteUser(userId) {
    if (userId === 'admin') return;
    await deleteDoc(doc(db, 'users', userId));
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    await setDoc(doc(db, 'settings', 'scoring'), settings);
    setStatusMessage('Puanlama ve hedef ayarları kaydedildi.');
  }

  async function handleSaveDailyLog(e) {
    e.preventDefault();
    if (!currentUser || currentUser.role !== 'student') return;
    const calc = calculateLogScoreAndFeedback(logForm, settings);
    const docId = `${currentUser.id}_${todayStr}`;
    const payload = {
      id: docId,
      studentId: currentUser.id,
      teacherId: currentUser.teacherId || '',
      date: todayStr,
      tvMin: calc.tvMin,
      phoneMin: calc.phoneMin,
      tabletMin: calc.tabletMin,
      deviceTotalMin: calc.deviceTotalMin,
      activityMinutes: calc.activityMinutes,
      activityTotalMin: calc.activityTotalMin,
      sleepScreenFreeMin: Number(logForm.sleepScreenFreeMin) || 0,
      alternatives: logForm.alternatives,
      mood: logForm.mood,
      note: logForm.note.trim(),
      score: calc.totalScore,
      breakdown: calc.breakdown,
      feedbackText: calc.feedbackText,
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'screenLogs', docId), payload);
    setLastSavedResult(calc);
    setStatusMessage('Akşam öz denetim kaydın kaydedildi.');
  }

  const students = useMemo(() => users.filter((u) => u.role === 'student'), [users]);

  const studentLeaderboard = useMemo(() => {
    const scopedStudents =
      currentUser?.role === 'teacher'
        ? students.filter((s) => s.teacherId === currentUser.id)
        : students;

    return scopedStudents
      .map((student) => {
        const sLogs = logs.filter((l) => l.studentId === student.id);
        const totalScore = sLogs.reduce((acc, l) => acc + (Number(l.score) || 0), 0);
        const avgMinutes =
          sLogs.length > 0
            ? Math.round(
                sLogs.reduce((acc, l) => acc + (Number(l.deviceTotalMin) || 0), 0) / sLogs.length
              )
            : 0;
        return {
          ...student,
          logCount: sLogs.length,
          totalScore,
          avgMinutes,
        };
      })
      .sort((a, b) => b.totalScore - a.totalScore || b.loginCount - a.loginCount);
  }, [currentUser, students, logs]);

  const visibleUsersForManager = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.role === 'admin') {
      return users.filter((u) => u.role !== 'admin');
    }
    if (currentUser.role === 'teacher') {
      return students.filter((s) => s.teacherId === currentUser.id);
    }
    return [];
  }, [currentUser, users, students]);

  const studentLogs = useMemo(() => {
    if (!currentUser || currentUser.role !== 'student') return [];
    return logs
      .filter((l) => l.studentId === currentUser.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [currentUser, logs]);

  const totalStudentPoints = useMemo(
    () => studentLogs.reduce((acc, l) => acc + (Number(l.score) || 0), 0),
    [studentLogs]
  );

  const liveCalc = useMemo(
    () => calculateLogScoreAndFeedback(logForm, settings),
    [logForm, settings]
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-600">
        Firestore bağlantısı kuruluyor...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100">
        <div className="w-full max-w-2xl space-y-4">
          <div className="bg-white rounded-2xl shadow-lg p-6 border border-slate-200">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 rounded-xl bg-emerald-600 text-white">
                <Activity className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold">EkranDengesi</h1>
                <p className="text-xs text-slate-500">
                  Öğrenci Öz Denetim ve Ekran Süresi Takibi
                </p>
              </div>
            </div>

            <div className="mb-5 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium">
              Bu uygulama Tosya Bilim ve Sanat Merkezi tarafından tasarlanmıştır.
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">
                {authError}
              </div>
            )}

            <form onSubmit={handleLogin} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Kullanıcı Adı</label>
                <input
                  type="text"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  placeholder="admin veya kullanıcı adı"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Parola</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full px-3 py-2 pr-9 rounded-lg border border-slate-300 text-sm"
                    placeholder="İlk giriş: son 4 hane"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-slate-500"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm"
                >
                  Giriş Yap
                </button>
              </div>
            </form>
          </div>

          <ScoringLogicCard settings={settings} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Activity className="w-6 h-6 text-emerald-600" />
            <div>
              <div className="font-bold text-slate-900">EkranDengesi</div>
              <div className="text-xs text-slate-500">
                {currentUser.name} ({currentUser.role}) • Giriş: {currentUser.loginCount || 0} •
                Tosya BİLSEM
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPwModalOpen(true)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm flex items-center gap-1.5 hover:bg-slate-50"
            >
              <KeyRound className="w-4 h-4" /> Parola Değiştir
            </button>
            <button
              onClick={() => setCurrentUserId(null)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" /> Çıkış
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {statusMessage && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
            <span>{statusMessage}</span>
            <button onClick={() => setStatusMessage('')} className="text-xs underline">
              Kapat
            </button>
          </div>
        )}

        {/* Admin & Teacher Panels */}
        {(currentUser.role === 'admin' || currentUser.role === 'teacher') && (
          <>
            <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h2 className="font-semibold text-base mb-4 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-emerald-600" />
                  {currentUser.role === 'admin' ? 'Öğretmen Ekle' : 'Öğrenci Ekle'}
                </h2>
                <form
                  onSubmit={currentUser.role === 'admin' ? handleAddTeacher : handleAddStudent}
                  className="space-y-3"
                >
                  <input
                    required
                    placeholder="Ad Soyad"
                    value={
                      currentUser.role === 'admin' ? teacherForm.name : studentForm.name
                    }
                    onChange={(e) =>
                      currentUser.role === 'admin'
                        ? setTeacherForm({ ...teacherForm, name: e.target.value })
                        : setStudentForm({ ...studentForm, name: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    required
                    placeholder="Kullanıcı adı"
                    value={
                      currentUser.role === 'admin'
                        ? teacherForm.username
                        : studentForm.username
                    }
                    onChange={(e) =>
                      currentUser.role === 'admin'
                        ? setTeacherForm({ ...teacherForm, username: e.target.value })
                        : setStudentForm({ ...studentForm, username: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    required
                    placeholder="Cep telefonu (son 4 hane ilk parola)"
                    value={
                      currentUser.role === 'admin' ? teacherForm.phone : studentForm.phone
                    }
                    onChange={(e) =>
                      currentUser.role === 'admin'
                        ? setTeacherForm({ ...teacherForm, phone: e.target.value })
                        : setStudentForm({ ...studentForm, phone: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    placeholder={
                      currentUser.role === 'admin' ? 'Branş' : 'Sınıf (ör. 6-A)'
                    }
                    value={
                      currentUser.role === 'admin'
                        ? teacherForm.branch
                        : studentForm.className
                    }
                    onChange={(e) =>
                      currentUser.role === 'admin'
                        ? setTeacherForm({ ...teacherForm, branch: e.target.value })
                        : setStudentForm({ ...studentForm, className: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <button
                    type="submit"
                    className="w-full py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium"
                  >
                    Kaydet
                  </button>
                </form>
              </div>

              <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
                <h2 className="font-semibold text-base mb-4 flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-600" />
                  Kullanıcı Listesi & Giriş Sayıları
                </h2>
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Ad Soyad</th>
                      <th className="py-2 pr-3">Rol</th>
                      <th className="py-2 pr-3">Giriş</th>
                      <th className="py-2 pr-3">Son Giriş</th>
                      <th className="py-2 pr-3">Parola</th>
                      <th className="py-2 text-right">İşlem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleUsersForManager.map((u) => (
                      <tr key={u.id} className="border-b border-slate-100">
                        <td className="py-2.5 pr-3 font-medium">{u.name}</td>
                        <td className="py-2.5 pr-3">{u.role}</td>
                        <td className="py-2.5 pr-3 font-semibold">{u.loginCount || 0}</td>
                        <td className="py-2.5 pr-3 text-xs text-slate-500">
                          {formatDateTime(u.lastLoginAt)}
                        </td>
                        <td className="py-2.5 pr-3">
                          {u.mustChangePassword ? (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs">
                              Varsayılan
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs">
                              Değiştirildi
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right space-x-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            title="Düzenle"
                            className="p-1.5 rounded border border-slate-200 hover:bg-slate-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetPasswordToPhone(u)}
                            title="Telefon son 4 hanesine sıfırla"
                            className="p-1.5 rounded border border-slate-200 hover:bg-slate-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            title="Aktif/Pasif"
                            className="p-1.5 rounded border border-slate-200 hover:bg-slate-50"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.id)}
                            title="Sil"
                            className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Student Score & Login Leaderboard */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
              <h2 className="font-semibold text-base mb-4 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                {currentUser.role === 'admin'
                  ? 'Genel Öğrenci Puan, Sıralama ve Giriş Raporu'
                  : 'Sınıf Öğrenci Puan, Sıralama ve Giriş Raporu'}
              </h2>
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">Sıra</th>
                    <th className="py-2 pr-3">Öğrenci</th>
                    <th className="py-2 pr-3">Sınıf</th>
                    <th className="py-2 pr-3">Giriş Sayısı</th>
                    <th className="py-2 pr-3">Kayıt Günü</th>
                    <th className="py-2 pr-3">Ort. Süre</th>
                    <th className="py-2 text-right">Toplam Puan</th>
                  </tr>
                </thead>
                <tbody>
                  {studentLeaderboard.map((s, idx) => (
                    <tr key={s.id} className="border-b border-slate-100">
                      <td className="py-2.5 pr-3 font-semibold">#{idx + 1}</td>
                      <td className="py-2.5 pr-3 font-medium">{s.name}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{s.className || '-'}</td>
                      <td className="py-2.5 pr-3">{s.loginCount || 0}</td>
                      <td className="py-2.5 pr-3">{s.logCount}</td>
                      <td className="py-2.5 pr-3">{s.avgMinutes} dk</td>
                      <td className="py-2.5 text-right font-bold text-emerald-700">
                        {s.totalScore}
                      </td>
                    </tr>
                  ))}
                  {studentLeaderboard.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-4 text-center text-slate-500">
                        Henüz öğrenci kaydı bulunmuyor.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
          </>
        )}

        {/* Admin Scoring Settings */}
        {currentUser.role === 'admin' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5">
            <h2 className="font-semibold text-base mb-4 flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-600" />
              Hedef ve Puanlama Ayarları
            </h2>
            <form onSubmit={handleSaveSettings} className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Günlük Hedef (dk)</label>
                <input
                  type="number"
                  value={settings.dailyTargetMin}
                  onChange={(e) =>
                    setSettings({ ...settings, dailyTargetMin: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Katılım Puanı</label>
                <input
                  type="number"
                  value={settings.baseAttendancePoint}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      baseAttendancePoint: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Hedef Bonusu</label>
                <input
                  type="number"
                  value={settings.targetBonusPoint}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      targetBonusPoint: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-slate-900 text-white text-sm flex items-center justify-center gap-2"
                >
                  <Save className="w-4 h-4" /> Ayarları Kaydet
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Student Screen */}
        {currentUser.role === 'student' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={handleSaveDailyLog}
              className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-base flex items-center gap-2">
                  <Clock className="w-4 h-4 text-emerald-600" />
                  Akşam Öz Denetim Formu ({todayStr})
                </h2>
                <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                  Tahmini Puan: {liveCalc.totalScore}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[
                  { key: 'tvMin', label: 'TV (dk)', icon: Tv },
                  { key: 'phoneMin', label: 'Telefon (dk)', icon: Smartphone },
                  { key: 'tabletMin', label: 'Tablet (dk)', icon: Activity },
                ].map(({ key, label, icon: Icon }) => (
                  <div key={key}>
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 mb-1">
                      <Icon className="w-3.5 h-3.5" /> {label}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={logForm[key]}
                      onChange={(e) =>
                        setLogForm({ ...logForm, [key]: Number(e.target.value) || 0 })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                ))}
              </div>

              <div>
                <div className="text-sm font-medium mb-2">
                  Hangi platform/etkinlikte kaç dakika geçirdin?
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ACTIVITY_OPTIONS.map((opt) => {
                    const checked = Boolean(logForm.selectedActivities?.[opt.key]);
                    return (
                      <div
                        key={opt.key}
                        className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <label className="flex items-center gap-2 text-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setLogForm({
                                ...logForm,
                                selectedActivities: {
                                  ...logForm.selectedActivities,
                                  [opt.key]: e.target.checked,
                                },
                              })
                            }
                          />
                          {opt.label}
                        </label>
                        {checked && (
                          <input
                            type="number"
                            min="0"
                            placeholder="dk"
                            value={logForm.activityMinutes?.[opt.key] ?? 0}
                            onChange={(e) =>
                              setLogForm({
                                ...logForm,
                                activityMinutes: {
                                  ...logForm.activityMinutes,
                                  [opt.key]: Number(e.target.value) || 0,
                                },
                              })
                            }
                            className="w-20 px-2 py-1 rounded border border-slate-300 text-sm text-right"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Yatmadan kaç dk önce ekranı kapattın?
                  </label>
                  <select
                    value={logForm.sleepScreenFreeMin}
                    onChange={(e) =>
                      setLogForm({
                        ...logForm,
                        sleepScreenFreeMin: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  >
                    <option value={0}>0 dk</option>
                    <option value={15}>15 dk (+5 puan)</option>
                    <option value={30}>30 dk (+10 puan)</option>
                    <option value={45}>45+ dk (+15 puan)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Günlük Ruh Hali</label>
                  <select
                    value={logForm.mood}
                    onChange={(e) => setLogForm({ ...logForm, mood: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  >
                    {MOOD_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-600 mb-2">
                  Ekran dışı alternatifler (+4 puan/seçim, maks +12)
                </div>
                <div className="flex flex-wrap gap-2">
                  {ALTERNATIVE_OPTIONS.map((alt) => {
                    const active = logForm.alternatives.includes(alt);
                    return (
                      <button
                        type="button"
                        key={alt}
                        onClick={() =>
                          setLogForm({
                            ...logForm,
                            alternatives: active
                              ? logForm.alternatives.filter((x) => x !== alt)
                              : [...logForm.alternatives, alt],
                          })
                        }
                        className={`px-3 py-1.5 rounded-full text-xs border ${
                          active
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {alt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {liveCalc.consistencyWarning && (
                <div className="p-3 rounded-lg bg-amber-50 text-amber-800 text-xs">
                  {liveCalc.consistencyWarning}
                </div>
              )}

              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" /> Kaydet ve Dönüt Al
              </button>
            </form>

            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
                  <Award className="w-4 h-4 text-amber-500" /> Toplam Puanın
                </div>
                <div className="text-3xl font-bold text-slate-900">{totalStudentPoints}</div>
                <p className="text-xs text-slate-600 mt-3 leading-relaxed">
                  {lastSavedResult?.feedbackText || liveCalc.feedbackText}
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <h3 className="font-semibold text-sm mb-3 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-600" /> Son 7 Gün
                </h3>
                <div className="space-y-2">
                  {getLast7Days().map((d) => {
                    const item = studentLogs.find((l) => l.date === d);
                    const total = item?.deviceTotalMin || 0;
                    return (
                      <div key={d} className="flex items-center justify-between text-xs">
                        <span className="text-slate-600">{d.slice(5)}</span>
                        <span className="font-medium">
                          {total} dk • {item?.score || 0} puan
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Scoring logic visible to all signed-in users */}
        <ScoringLogicCard settings={settings} />
      </main>

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-lg">
              {editingUser.role === 'teacher' ? 'Öğretmeni Düzenle' : 'Öğrenciyi Düzenle'}
            </h3>
            <form onSubmit={handleUpdateUser} className="space-y-3">
              <input
                required
                placeholder="Ad Soyad"
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                required
                placeholder="Kullanıcı adı"
                value={editForm.username}
                onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                required
                placeholder="Cep telefonu"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              {editingUser.role === 'teacher' ? (
                <input
                  placeholder="Branş"
                  value={editForm.branch}
                  onChange={(e) => setEditForm({ ...editForm, branch: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              ) : (
                <input
                  placeholder="Sınıf (ör. 6-A)"
                  value={editForm.className}
                  onChange={(e) => setEditForm({ ...editForm, className: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-sm"
                >
                  Güncelle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Password Change Modal */}
      {pwModalOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4">
            <h3 className="font-bold text-lg">
              {currentUser.mustChangePassword
                ? 'İlk Giriş: Parolanızı Değiştirin'
                : 'Parola Değiştir'}
            </h3>
            {pwError && <div className="text-xs text-red-600">{pwError}</div>}
            <form onSubmit={handlePasswordChange} className="space-y-3">
              <input
                type="password"
                required
                placeholder="Yeni parola (en az 4 karakter)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="password"
                required
                placeholder="Yeni parola tekrar"
                value={newPasswordConfirm}
                onChange={(e) => setNewPasswordConfirm(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <div className="flex justify-end gap-2">
                {!currentUser.mustChangePassword && (
                  <button
                    type="button"
                    onClick={() => setPwModalOpen(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                  >
                    İptal
                  </button>
                )}
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-sm"
                >
                  Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

```
