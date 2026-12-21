import * as XLSX from 'xlsx';

const USERS_KEY = 'hepatoscan_users_v1';
const SESSION_KEY = 'hepatoscan_active_user_v1';
const RECORDS_PREFIX = 'hepatoscan_records_';

export function getUsers() {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY)) || {};
  } catch {
    return {};
  }
}

export function getActiveUser() {
  try {
    const email = localStorage.getItem(SESSION_KEY);
    if (!email) return null;
    const users = getUsers();
    return users[email] || null;
  } catch {
    return null;
  }
}

export function registerOrUpdateUser({ name, email, clinic }) {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  const users = getUsers();
  const profile = {
    email: cleanEmail,
    name: name?.trim() || users[cleanEmail]?.name || cleanEmail.split('@')[0],
    clinic: clinic?.trim() || users[cleanEmail]?.clinic || 'HepatoScan Clinic',
    createdAt: users[cleanEmail]?.createdAt || new Date().toISOString(),
  };
  users[cleanEmail] = profile;
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
  localStorage.setItem(SESSION_KEY, cleanEmail);
  return profile;
}

export function loginUserByEmail(email) {
  const cleanEmail = email.trim().toLowerCase();
  const users = getUsers();
  if (!users[cleanEmail]) {
    throw new Error('No profile found for this email. Please create a profile first.');
  }
  localStorage.setItem(SESSION_KEY, cleanEmail);
  return users[cleanEmail];
}

export function logoutUser() {
  localStorage.removeItem(SESSION_KEY);
}

export function getUserRecords(email) {
  if (!email) return [];
  try {
    return JSON.parse(localStorage.getItem(`${RECORDS_PREFIX}${email.toLowerCase()}`)) || [];
  } catch {
    return [];
  }
}

export function saveUserRecord(email, record) {
  const key = `${RECORDS_PREFIX}${email.toLowerCase()}`;
  const existing = getUserRecords(email);
  const updated = [record, ...existing];
  localStorage.setItem(key, JSON.stringify(updated));
  return updated;
}

export function deleteUserRecord(email, recordId) {
  const key = `${RECORDS_PREFIX}${email.toLowerCase()}`;
  const updated = getUserRecords(email).filter((r) => r.id !== recordId);
  localStorage.setItem(key, JSON.stringify(updated));
  return updated;
}

export function exportRecordsToExcel(user, records) {
  if (!records || records.length === 0) return;

  // Map rows to clean Excel columns (rename keys here to match hepatoscan_vitals_dataset.csv exactly)
  const rows = records.map((r, index) => ({
    S_No: index + 1,
    Date: r.date,
    Patient_ID: r.patientName,
    Age: r.patientAge,
    Heart_Rate_bpm: r.heartRate,
    SpO2_pct: r.spo2,
    Temperature_C: r.temperature,
    Blood_Pressure_mmHg: r.bloodPressure,
    Vitals_Status: r.abnormalCount > 0 ? `${r.abnormalCount} Flagged` : 'Normal',
    Predicted_Stage: r.stage,
    Stage_Name: r.stageName,
    Confidence_pct: r.confidence,
    Clinical_Guidance: r.recommendation,
    Recorded_By_Email: user.email,
    Clinic_User_Name: user.name,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 6 },  // S_No
    { wch: 20 }, // Date
    { wch: 16 }, // Patient_ID
    { wch: 6 },  // Age
    { wch: 15 }, // Heart_Rate_bpm
    { wch: 10 }, // SpO2_pct
    { wch: 14 }, // Temperature_C
    { wch: 20 }, // Blood_Pressure_mmHg
    { wch: 14 }, // Vitals_Status
    { wch: 15 }, // Predicted_Stage
    { wch: 22 }, // Stage_Name
    { wch: 14 }, // Confidence_pct
    { wch: 45 }, // Clinical_Guidance
    { wch: 24 }, // Recorded_By_Email
    { wch: 18 }, // Clinic_User_Name
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'HepatoScan_Records');

  const safeEmail = user.email.split('@')[0].replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(workbook, `HepatoScan_Dataset_${safeEmail}.xlsx`);
}