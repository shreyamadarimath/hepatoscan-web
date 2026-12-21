import React, { useState, useRef } from 'react';
import {
  Activity,
  UploadCloud,
  HeartPulse,
  Thermometer,
  Wind,
  Gauge,
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileImage,
  RefreshCw,
  Stethoscope,
  Info,
  Download,
  Send,
  Mail,
  MessageSquare,
  Users,
  X,
  LogOut,
  UserCircle2,
  FileSpreadsheet,
  Trash2,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import {
  METAVIR_STAGES,
  evaluateVitals,
  analyzeUltrasound,
} from './utils/medicalRules';
import {
  getActiveUser,
  registerOrUpdateUser,
  loginUserByEmail,
  logoutUser,
  getUserRecords,
  saveUserRecord,
  deleteUserRecord,
  exportRecordsToExcel,
} from './utils/userStore';

const TEAM_MEMBERS = [
  { name: 'Saniya J', usn: '2AV24CI019' },
  { name: 'Saniya M', usn: '2AV24CI020' },
  { name: 'Shreeya M', usn: '2AV24CI024' },
];

export default function App() {
  // Auth & per-user Excel records state
  const [user, setUser] = useState(() => getActiveUser());
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [authForm, setAuthForm] = useState({ name: '', email: '', clinic: '' });
  const [authError, setAuthError] = useState('');
  const [records, setRecords] = useState(() => {
    const active = getActiveUser();
    return active ? getUserRecords(active.email) : [];
  });

  // Patient & vitals form state
  const [patientName, setPatientName] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [vitals, setVitals] = useState({
    heartRate: '',
    spo2: '',
    temperature: '',
    bloodPressure: '',
  });

  // Image & analysis state
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  // Grad-CAM viewer controls
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [heatmapOpacity, setHeatmapOpacity] = useState(0.55);

  // PDF & Share state
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [shareStatus, setShareStatus] = useState('');

  const fileInputRef = useRef(null);
  const reportRef = useRef(null);

  // Auth handlers
  const handleAuthSubmit = (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const profile =
        authMode === 'login'
          ? loginUserByEmail(authForm.email)
          : registerOrUpdateUser(authForm);
      setUser(profile);
      setRecords(getUserRecords(profile.email));
      setAuthForm({ name: '', email: '', clinic: '' });
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const handleLogout = () => {
    logoutUser();
    setUser(null);
    setRecords([]);
    setResult(null);
    setPatientName('');
    setPatientAge('');
    setVitals({ heartRate: '', spo2: '', temperature: '', bloodPressure: '' });
    setImageFile(null);
    setImagePreview(null);
    setError('');
  };

  // Image upload handlers
  const handleFileChange = (file) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setError('Please upload a valid JPEG or PNG B-mode ultrasound image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('File size must be under 10 MB.');
      return;
    }
    setError('');
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setResult(null);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files[0];
    handleFileChange(droppedFile);
  };

  // Analysis submit handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!imageFile) {
      setError('Please upload a liver ultrasound image first.');
      return;
    }

    setError('');
    setIsAnalyzing(true);

    try {
      const formData = new FormData();
      formData.append('image', imageFile);
      formData.append('patient_name', patientName || 'Anonymous');
      formData.append('patient_age', patientAge || '0');
      formData.append('heart_rate', vitals.heartRate);
      formData.append('spo2', vitals.spo2);
      formData.append('temperature', vitals.temperature);
      formData.append('blood_pressure', vitals.bloodPressure);

      const prediction = await analyzeUltrasound(formData, imageFile);
      setResult(prediction);
      setShowHeatmap(true);

      // Save analyzed entry to logged-in user's Excel dataset
      const stageMeta =
        METAVIR_STAGES.find((s) => s.code === prediction.stage) || METAVIR_STAGES[0];
      const flagged = evaluateVitals(vitals).filter((v) => v.status === 'abnormal').length;
      const newRecord = {
        id: Date.now(),
        date: new Date().toLocaleString(),
        patientName: patientName || 'Anonymous',
        patientAge: patientAge || 'N/A',
        heartRate: vitals.heartRate || '',
        spo2: vitals.spo2 || '',
        temperature: vitals.temperature || '',
        bloodPressure: vitals.bloodPressure || '',
        abnormalCount: flagged,
        stage: prediction.stage,
        stageName: stageMeta.name,
        confidence: prediction.confidence,
        recommendation: stageMeta.recommendation,
      };
      setRecords(saveUserRecord(user.email, newRecord));
    } catch (err) {
      setError(err.message || 'Analysis failed. Please try again.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleReset = () => {
    setPatientName('');
    setPatientAge('');
    setVitals({ heartRate: '', spo2: '', temperature: '', bloodPressure: '' });
    setImageFile(null);
    setImagePreview(null);
    setResult(null);
    setError('');
    setShareStatus('');
  };

  // PDF generation & sharing helpers
  const buildPdfBlob = async () => {
    if (!reportRef.current) return null;
    const canvas = await html2canvas(reportRef.current, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#f8fafc',
    });
    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

    pdf.setFillColor(15, 118, 110);
    pdf.rect(0, 0, pdfWidth, 16, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(13);
    pdf.setFont('helvetica', 'bold');
    pdf.text('HepatoScan — Liver Fibrosis Staging & Vitals Report', 10, 10.5);

    pdf.addImage(imgData, 'PNG', 6, 20, pdfWidth - 12, Math.min(pdfHeight - 12, 250));

    const footerY = pdf.internal.pageSize.getHeight() - 10;
    pdf.setTextColor(100, 116, 139);
    pdf.setFontSize(8);
    pdf.setFont('helvetica', 'normal');
    pdf.text(
      `Developed by: ${TEAM_MEMBERS.map((m) => `${m.name} (${m.usn})`).join(', ')}  |  A.G.M. RCET, Varur`,
      10,
      footerY
    );

    const safeName = (patientName || 'Patient').replace(/[^a-zA-Z0-9_-]/g, '_');
    return { pdf, filename: `HepatoScan_Report_${safeName}.pdf` };
  };

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const data = await buildPdfBlob();
      if (data) {
        data.pdf.save(data.filename);
      }
    } catch {
      setError('Could not generate PDF. Please try again.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleNativeSharePdf = async () => {
    setIsGeneratingPdf(true);
    setShareStatus('');
    try {
      const data = await buildPdfBlob();
      if (!data) return;
      const pdfBlob = data.pdf.output('blob');
      const file = new File([pdfBlob], data.filename, { type: 'application/pdf' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'HepatoScan Analysis Report',
          text: `Liver fibrosis staging report for ${patientName || 'Patient'} — Stage: ${result?.stage} (${result?.confidence}% confidence).`,
          files: [file],
        });
        setShareStatus('Report shared successfully.');
      } else {
        data.pdf.save(data.filename);
        setShareStatus('Direct file sharing is not supported on this browser; PDF downloaded instead.');
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setShareStatus('Could not share file. Use Download PDF and attach manually.');
      }
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleSendEmail = async () => {
    if (!recipientEmail.trim()) {
      setShareStatus('Please enter a valid email address.');
      return;
    }
    setIsGeneratingPdf(true);
    try {
      const data = await buildPdfBlob();
      if (data) {
        data.pdf.save(data.filename);
      }
      const subject = encodeURIComponent(
        `HepatoScan Report — ${patientName || 'Patient'} (Stage ${result?.stage})`
      );
      const body = encodeURIComponent(
        `Hello,\n\nPlease find the HepatoScan Liver Fibrosis Staging & Vitals Screening summary below (the full PDF report "${data?.filename}" has been downloaded — please attach it to this email).\n\n` +
          `Patient: ${patientName || 'Anonymous'} (Age: ${patientAge || 'N/A'})\n` +
          `Predicted Stage: ${result?.stage} — ${activeStage?.name}\n` +
          `Model Confidence: ${result?.confidence}%\n` +
          `Guidance: ${activeStage?.recommendation}\n\n` +
          `Vitals:\n` +
          vitalsReport.map((v) => `- ${v.label}: ${v.value} (${v.status})`).join('\n') +
          `\n\nRegards,\n${user.name} (${user.email})\nHepatoScan Team (${TEAM_MEMBERS.map((m) => m.name).join(', ')})`
      );
      window.open(
        `mailto:${encodeURIComponent(recipientEmail)}?subject=${subject}&body=${body}`,
        '_blank'
      );
      setShareStatus('PDF downloaded and email draft opened. Attach the PDF and click Send.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleSendWhatsApp = async () => {
    const cleanPhone = recipientPhone.replace(/[^\d]/g, '');
    setIsGeneratingPdf(true);
    try {
      const data = await buildPdfBlob();
      if (data) {
        data.pdf.save(data.filename);
      }
      const text = encodeURIComponent(
        `*HepatoScan Analysis Report*\n` +
          `Patient: ${patientName || 'Anonymous'} (Age: ${patientAge || 'N/A'})\n` +
          `Stage: *${result?.stage} — ${activeStage?.name}*\n` +
          `Confidence: ${result?.confidence}%\n` +
          `Vitals Flagged: ${abnormalCount}\n` +
          `Guidance: ${activeStage?.recommendation}\n\n` +
          `(Full PDF downloaded as ${data?.filename})`
      );
      const waUrl = cleanPhone
        ? `https://wa.me/${cleanPhone}?text=${text}`
        : `https://wa.me/?text=${text}`;
      window.open(waUrl, '_blank');
      setShareStatus('PDF downloaded and WhatsApp opened with the report summary.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Auth Gate Screen
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm max-w-md w-full p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">HepatoScan</h1>
              <p className="text-xs text-slate-500">
                Sign in to save & export your patient records
              </p>
            </div>
          </div>

          <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
              }}
              className={`flex-1 py-2 rounded-md transition ${
                authMode === 'login' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              Login with Email
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
              }}
              className={`flex-1 py-2 rounded-md transition ${
                authMode === 'register' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              Create Profile
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            {authMode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={authForm.name}
                    onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                    placeholder="Dr. / User Name"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Clinic / Department (optional)
                  </label>
                  <input
                    type="text"
                    value={authForm.clinic}
                    onChange={(e) => setAuthForm({ ...authForm, clinic: e.target.value })}
                    placeholder="e.g., A.G.M. Health Center"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                </div>
              </>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                placeholder="name@example.com"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 outline-none"
              />
            </div>

            {authError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full bg-teal-600 hover:bg-teal-700 text-white font-semibold py-2.5 rounded-xl text-sm transition"
            >
              {authMode === 'login' ? 'Login' : 'Create Profile & Continue'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 text-center">
            Dept. of CSE (AIML) • {TEAM_MEMBERS.map((m) => m.name).join(', ')}
          </div>
        </div>
      </div>
    );
  }

  const activeStage = result
    ? METAVIR_STAGES.find((s) => s.code === result.stage) || METAVIR_STAGES[0]
    : null;

  const vitalsReport = evaluateVitals(vitals);
  const abnormalCount = vitalsReport.filter((v) => v.status === 'abnormal').length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Responsive Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-0 sm:h-16 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 leading-tight">
                HepatoScan
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500">
                Liver Fibrosis Staging & Vitals Screening
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-slate-100 text-slate-700">
              <UserCircle2 className="w-3.5 h-3.5 text-teal-600" />
              {user.name}
            </span>
            <button
              onClick={() => exportRecordsToExcel(user, records)}
              disabled={records.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel ({records.length})</span>
            </button>
            {result && (
              <>
                <button
                  onClick={handleDownloadPdf}
                  disabled={isGeneratingPdf}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Download PDF</span>
                  <span className="sm:hidden">PDF</span>
                </button>
                <button
                  onClick={() => {
                    setShareStatus('');
                    setShowShareModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg bg-teal-600 text-white hover:bg-teal-700 transition"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </>
            )}
            <button
              onClick={handleLogout}
              title="Logout"
              className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
        {/* Intro Banner */}
        <div className="mb-6 sm:mb-8 bg-gradient-to-r from-teal-700 to-cyan-700 rounded-2xl p-5 sm:p-6 text-white shadow-sm">
          <h2 className="text-lg sm:text-2xl font-bold mb-1.5 sm:mb-2">
            Automated Liver Fibrosis Staging (METAVIR F0–F4)
          </h2>
          <p className="text-teal-50 text-xs sm:text-sm max-w-3xl leading-relaxed">
            Upload a B-mode liver ultrasound image and enter patient vitals to receive a deep learning
            fibrosis stage prediction, Grad-CAM explainability heatmap, PDF report, and automatic Excel logging.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
          {/* Left Column: Upload & Vitals Form */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleSubmit}
              className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-5 sm:space-y-6"
            >
              {/* Patient Info */}
              <div>
                <h3 className="text-xs sm:text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">
                  1. Patient Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Patient Name / ID
                    </label>
                    <input
                      type="text"
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      placeholder="e.g., PT-1042"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Age</label>
                    <input
                      type="number"
                      min="1"
                      max="120"
                      value={patientAge}
                      onChange={(e) => setPatientAge(e.target.value)}
                      placeholder="45"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Ultrasound Image Upload */}
              <div>
                <h3 className="text-xs sm:text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">
                  2. Ultrasound Image (B-Mode)
                </h3>
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-4 sm:p-5 text-center cursor-pointer transition ${
                    imagePreview
                      ? 'border-teal-500 bg-teal-50/30'
                      : 'border-slate-300 hover:border-teal-400 hover:bg-slate-50'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png"
                    className="hidden"
                    onChange={(e) => handleFileChange(e.target.files[0])}
                  />
                  {imagePreview ? (
                    <div className="space-y-2">
                      <img
                        src={imagePreview}
                        alt="Ultrasound preview"
                        className="w-full h-40 sm:h-44 object-contain rounded-lg bg-black"
                      />
                      <p className="text-xs text-teal-700 font-medium flex items-center justify-center gap-1.5 break-all">
                        <FileImage className="w-3.5 h-3.5 shrink-0" />
                        {imageFile?.name} (tap to replace)
                      </p>
                    </div>
                  ) : (
                    <div className="py-5 sm:py-6 space-y-2">
                      <UploadCloud className="w-9 h-9 sm:w-10 sm:h-10 text-teal-600 mx-auto" />
                      <p className="text-sm font-medium text-slate-700">
                        Tap to upload or drag and drop
                      </p>
                      <p className="text-xs text-slate-500">JPEG or PNG B-mode scan (max 10 MB)</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Vitals Form */}
              <div>
                <h3 className="text-xs sm:text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">
                  3. Patient Vitals
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                      <HeartPulse className="w-3.5 h-3.5 text-rose-500" />
                      Heart Rate (bpm)
                    </label>
                    <input
                      type="number"
                      placeholder="76"
                      value={vitals.heartRate}
                      onChange={(e) => setVitals({ ...vitals, heartRate: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                      <Wind className="w-3.5 h-3.5 text-sky-500" />
                      SpO₂ (%)
                    </label>
                    <input
                      type="number"
                      placeholder="98"
                      value={vitals.spo2}
                      onChange={(e) => setVitals({ ...vitals, spo2: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                      <Thermometer className="w-3.5 h-3.5 text-amber-500" />
                      Temp (°C)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      placeholder="36.6"
                      value={vitals.temperature}
                      onChange={(e) => setVitals({ ...vitals, temperature: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                      <Gauge className="w-3.5 h-3.5 text-indigo-500" />
                      BP (mmHg)
                    </label>
                    <input
                      type="text"
                      placeholder="118/76"
                      value={vitals.bloodPressure}
                      onChange={(e) => setVitals({ ...vitals, bloodPressure: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 outline-none"
                    />
                  </div>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {error}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 pt-1">
                <button
                  type="submit"
                  disabled={isAnalyzing}
                  className="flex-1 bg-teal-600 hover:bg-teal-700 disabled:bg-teal-400 text-white font-semibold py-2.5 px-4 rounded-xl text-sm transition flex items-center justify-center gap-2 shadow-sm"
                >
                  {isAnalyzing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Running CNN & Grad-CAM...
                    </>
                  ) : (
                    <>
                      <Activity className="w-4 h-4" />
                      Analyze Scan & Vitals
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50 text-sm font-medium transition"
                >
                  Reset
                </button>
              </div>
            </form>
          </div>

          {/* Right Column: Doctor Dashboard / Results */}
          <div className="lg:col-span-7 space-y-6">
            {!result ? (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-10 text-center flex flex-col items-center justify-center min-h-[340px] sm:min-h-[420px]">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-4">
                  <Activity className="w-7 h-7 sm:w-8 sm:h-8" />
                </div>
                <h3 className="text-base sm:text-lg font-semibold text-slate-800 mb-1">
                  Doctor Dashboard Ready
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md mb-6 sm:mb-8">
                  Upload a B-mode liver ultrasound image and click{' '}
                  <strong>Analyze Scan & Vitals</strong> to view the predicted METAVIR fibrosis stage,
                  Grad-CAM explanation, and vital sign alerts.
                </p>

                <div className="w-full max-w-lg text-left">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    METAVIR Fibrosis Scale Reference
                  </p>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {METAVIR_STAGES.map((stage) => (
                      <div
                        key={stage.code}
                        className="rounded-lg p-2 border text-center bg-slate-50 border-slate-200"
                      >
                        <div
                          className="w-3 h-3 rounded-full mx-auto mb-1"
                          style={{ backgroundColor: stage.color }}
                        />
                        <div className="text-xs font-bold text-slate-800">{stage.code}</div>
                        <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                          {stage.name.split(' ')[0]}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div ref={reportRef} className="space-y-5 sm:space-y-6 rounded-2xl">
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 shadow-sm">
                    <div>
                      <span className="font-bold text-slate-900">Patient:</span>{' '}
                      {patientName || 'Anonymous'}
                    </div>
                    <div>
                      <span className="font-bold text-slate-900">Age:</span>{' '}
                      {patientAge || 'N/A'}
                    </div>
                    <div>
                      <span className="font-bold text-slate-900">Date:</span>{' '}
                      {new Date().toLocaleDateString()}
                    </div>
                  </div>

                  <div className={`rounded-2xl border p-4 sm:p-6 shadow-sm ${activeStage.bgClass}`}>
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${activeStage.badgeClass}`}
                          >
                            {activeStage.code}
                          </span>
                          <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider opacity-80">
                            Predicted Fibrosis Stage
                          </span>
                        </div>
                        <h3 className="text-xl sm:text-2xl font-bold">{activeStage.name}</h3>
                        <p className="text-xs sm:text-sm mt-1 opacity-90">
                          {activeStage.description}
                        </p>
                      </div>
                      <div className="sm:text-right">
                        <div className="text-[11px] uppercase font-semibold opacity-75">
                          Model Confidence
                        </div>
                        <div className="text-2xl sm:text-3xl font-extrabold">
                          {result.confidence}%
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 pt-3 border-t border-black/10 text-xs flex items-start gap-2">
                      <Info className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        <strong>Clinical Guidance:</strong> {activeStage.recommendation}
                      </span>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          Explainable AI: Grad-CAM Heatmap Overlay
                        </h4>
                        <p className="text-xs text-slate-500">
                          Highlighted regions indicate areas driving the CNN classification.
                        </p>
                      </div>
                      <button
                        onClick={() => setShowHeatmap((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 transition"
                      >
                        {showHeatmap ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            Hide Heatmap
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            Show Heatmap
                          </>
                        )}
                      </button>
                    </div>

                    <div className="relative w-full h-56 sm:h-64 bg-black rounded-xl overflow-hidden flex items-center justify-center">
                      <img
                        src={imagePreview}
                        alt="Analyzed Ultrasound"
                        className="w-full h-full object-contain"
                      />
                      {showHeatmap &&
                        (result.heatmapUrl ? (
                          <img
                            src={result.heatmapUrl}
                            alt="Grad-CAM Overlay"
                            style={{ opacity: heatmapOpacity }}
                            className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                          />
                        ) : (
                          <div
                            style={{
                              opacity: heatmapOpacity,
                              background:
                                'radial-gradient(circle at 52% 48%, rgba(255,0,0,0.85) 0%, rgba(255,165,0,0.65) 22%, rgba(255,255,0,0.45) 38%, rgba(0,255,120,0.18) 55%, rgba(0,0,255,0) 75%)',
                            }}
                            className="absolute inset-0 pointer-events-none mix-blend-screen"
                          />
                        ))}
                    </div>

                    {showHeatmap && (
                      <div className="mt-3 flex items-center gap-3">
                        <span className="text-xs text-slate-500 font-medium whitespace-nowrap">
                          Opacity
                        </span>
                        <input
                          type="range"
                          min="0.1"
                          max="1"
                          step="0.05"
                          value={heatmapOpacity}
                          onChange={(e) => setHeatmapOpacity(Number(e.target.value))}
                          className="flex-1 accent-teal-600"
                        />
                        <span className="text-xs font-mono text-slate-600 w-10 text-right">
                          {Math.round(heatmapOpacity * 100)}%
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">
                      <h4 className="text-sm font-bold text-slate-900 mb-3">
                        Stage Probability Distribution
                      </h4>
                      <div className="h-44 sm:h-48">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={result.probabilities}>
                            <XAxis dataKey="stage" tick={{ fontSize: 12 }} />
                            <YAxis unit="%" tick={{ fontSize: 11 }} />
                            <Tooltip formatter={(val) => [`${val}%`, 'Probability']} />
                            <Bar dataKey="probability" radius={[6, 6, 0, 0]}>
                              {result.probabilities.map((entry, idx) => (
                                <Cell key={idx} fill={entry.fill} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="text-sm font-bold text-slate-900">Vitals Screening</h4>
                        {abnormalCount > 0 ? (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                            {abnormalCount} Flagged
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                            Normal / Pending
                          </span>
                        )}
                      </div>
                      <div className="space-y-2">
                        {vitalsReport.map((item) => (
                          <div
                            key={item.label}
                            className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-100"
                          >
                            <div>
                              <div className="font-semibold text-slate-800">{item.label}</div>
                              <div className="text-[10px] text-slate-400">
                                Ref: {item.normalRange}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-slate-700">
                                {item.value}
                              </span>
                              {item.status === 'abnormal' && (
                                <AlertTriangle className="w-4 h-4 text-red-500" />
                              )}
                              {item.status === 'normal' && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={handleDownloadPdf}
                    disabled={isGeneratingPdf}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 transition disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    {isGeneratingPdf ? 'Generating PDF...' : 'Download Full PDF Report'}
                  </button>
                  <button
                    onClick={() => {
                      setShareStatus('');
                      setShowShareModal(true);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-sm font-semibold text-white transition shadow-sm"
                  >
                    <Send className="w-4 h-4" />
                    Send PDF Report to User
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Logged-In User's Saved Excel Records */}
        <section className="mt-8 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Saved Patient Records ({user.email})
              </h3>
              <p className="text-xs text-slate-500">
                Every analyzed scan is automatically logged here and ready to export as an Excel (.xlsx) sheet.
              </p>
            </div>
            <button
              onClick={() => exportRecordsToExcel(user, records)}
              disabled={records.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold transition"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Download Excel (.xlsx)
            </button>
          </div>

          {records.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
              No records saved yet. Upload an ultrasound scan and click{' '}
              <strong>Analyze Scan & Vitals</strong> to log your first row.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Patient</th>
                    <th className="py-2 pr-3">Age</th>
                    <th className="py-2 pr-3">HR</th>
                    <th className="py-2 pr-3">SpO₂</th>
                    <th className="py-2 pr-3">Temp</th>
                    <th className="py-2 pr-3">BP</th>
                    <th className="py-2 pr-3">Stage</th>
                    <th className="py-2 pr-3">Confidence</th>
                    <th className="py-2 pr-3">Vitals</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {records.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 whitespace-nowrap text-slate-500">{r.date}</td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-800">{r.patientName}</td>
                      <td className="py-2.5 pr-3">{r.patientAge}</td>
                      <td className="py-2.5 pr-3 font-mono">{r.heartRate || '—'}</td>
                      <td className="py-2.5 pr-3 font-mono">{r.spo2 || '—'}</td>
                      <td className="py-2.5 pr-3 font-mono">{r.temperature || '—'}</td>
                      <td className="py-2.5 pr-3 font-mono">{r.bloodPressure || '—'}</td>
                      <td className="py-2.5 pr-3 font-bold text-teal-700">{r.stage}</td>
                      <td className="py-2.5 pr-3">{r.confidence}%</td>
                      <td className="py-2.5 pr-3">
                        {r.abnormalCount > 0 ? (
                          <span className="text-red-600 font-semibold">
                            {r.abnormalCount} Flagged
                          </span>
                        ) : (
                          <span className="text-emerald-600 font-semibold">Normal</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          onClick={() => setRecords(deleteUserRecord(user.email, r.id))}
                          className="text-slate-400 hover:text-red-600 p-1"
                          title="Delete row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Send Report Modal */}
      {showShareModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Send PDF Analysis Report</h3>
              <button
                onClick={() => setShowShareModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Share the analysis directly from your device or send a pre-filled summary via Email or
              WhatsApp while automatically downloading the PDF file.
            </p>

            <button
              onClick={handleNativeSharePdf}
              disabled={isGeneratingPdf}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Share PDF Directly (Device Share Sheet)
            </button>

            <div className="border-t border-slate-100 pt-3 space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">
                  Recipient Email
                </label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="doctor@clinic.com"
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                  <button
                    onClick={handleSendEmail}
                    disabled={isGeneratingPdf}
                    className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">
                  WhatsApp Number (with country code, optional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={recipientPhone}
                    onChange={(e) => setRecipientPhone(e.target.value)}
                    placeholder="919876543210"
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-teal-500 outline-none"
                  />
                  <button
                    onClick={handleSendWhatsApp}
                    disabled={isGeneratingPdf}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    WhatsApp
                  </button>
                </div>
              </div>
            </div>

            {shareStatus && (
              <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-xs">
                {shareStatus}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Responsive Footer with Project Team Members */}
      <footer className="bg-white border-t border-slate-200 mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-700">
                <Users className="w-3.5 h-3.5" />
                Project Team — Dept. of CSE (AIML)
              </div>
              <p className="text-xs text-slate-500">
                A.G.M. Rural College of Engineering & Technology, Varur (Affiliated to VTU, Belagavi)
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {TEAM_MEMBERS.map((member) => (
                <div
                  key={member.usn}
                  className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                >
                  <div className="font-semibold text-slate-800">{member.name}</div>
                  <div className="text-[11px] font-mono text-slate-500">{member.usn}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-1 text-[11px] text-slate-500">
            <span>
              Guided by <strong>Mrs. Neha Harlapur</strong> &{' '}
              <strong>Mr. Irshad Ahmed Gorikhan (HOD CSE AIML)</strong>
            </span>
            <span>For educational & point-of-care screening demonstration only.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}