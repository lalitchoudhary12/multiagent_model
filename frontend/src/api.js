// import axios from "axios";

// const API_BASE = "http://localhost:8000/api";

// export const checkAvailability = (email, date) =>
//   axios.post(`${API_BASE}/availability/check`, { email, date });

// export const sendMail = (to, time) =>
//   axios.post(`${API_BASE}/mail/send`, { to, time });

// export const readLatestReply = () =>
//   axios.get(`${API_BASE}/reply/latest`);

// export const interpretReply = (body) =>
//   axios.post(`${API_BASE}/scheduler/interpret`, { body });

// export const createEvent = (email, start, end) =>
//   axios.post(`${API_BASE}/scheduler/create-event`, { email, start, end });








import axios from "axios";

const API_BASE = "http://localhost:8000";

export const getAuthUrl = () => axios.get(`${API_BASE}/auth/url`);
export const checkAvailability = (user_email, attendees, date, meeting_duration_minutes = 30) =>
  axios.post(`${API_BASE}/api/availability/check`, { user_email, attendees, date, meeting_duration_minutes });
export const sendMail = (user_email, to, subject, body) =>
  axios.post(`${API_BASE}/api/mail/send`, { user_email, to, subject, body });
export const readLatestReply = (user_email, q = "") =>
  axios.get(`${API_BASE}/api/reply/latest`, { params: { user_email, q } });
export const interpretReply = (body) =>
  axios.post(`${API_BASE}/api/reply/interpret`, { body_text: body });
export const createEvent = (user_email, attendees, summary, start, end) =>
  axios.post(`${API_BASE}/api/scheduler/create`, { user_email, attendees, summary, start, end });
export const aggregateReplies = (user_email, attendees, limit=5) =>
  axios.get(`${API_BASE}/api/reply/aggregate`, { params: { user_email, attendees, limit } });
export const aggregateRepliesByThread = (user_email, thread_id) =>
  axios.get(`${API_BASE}/api/reply/aggregate-thread`, { params: { user_email, thread_id } });
export const threadReplies = (user_email, thread_id) =>
  axios.get(`${API_BASE}/api/reply/thread-replies`, { params: { user_email, thread_id } });
