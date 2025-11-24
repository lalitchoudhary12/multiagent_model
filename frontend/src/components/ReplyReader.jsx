// import React, { useState } from "react";
// import { readLatestReply, interpretReply } from "../api";

// export default function ReplyReader() {
//   const [reply, setReply] = useState("");
//   const [intent, setIntent] = useState("");

//   const fetchReply = async () => {
//     const res = await readLatestReply();
//     setReply(res.data.body);
//   };

//   const analyzeReply = async () => {
//     const res = await interpretReply(reply);
//     setIntent(JSON.stringify(res.data, null, 2));
//   };

//   return (
//     <section>
//       <h2>3. Read & Analyze Reply</h2>
      
//       <button onClick={fetchReply}>Read Latest Email</button>

//       {reply && (
//         <>
//           <pre className="result-box">{reply}</pre>
//           <button onClick={analyzeReply}>Analyze Reply (Gemini)</button>
//         </>
//       )}

//       {intent && <pre className="result-box">{intent}</pre>}
//     </section>
//   );
// }








import React, { useState } from "react";
import { readLatestReply, interpretReply, aggregateRepliesByThread } from "../api";

export default function ReplyReader({ userEmail }) {
  const [reply, setReply] = useState("");
  const [intent, setIntent] = useState("");
  const [loading, setLoading] = useState(false);
  const [aggregate, setAggregate] = useState(null);
  const [report, setReport] = useState(null);

  const formatEmailReply = (data) => {
    if (typeof data === "string") return data;
    
    let formatted = `📧 Latest Email Reply\n\n`;
    
    if (data.subject) {
      formatted += `📋 Subject: ${data.subject}\n`;
    }
    
    if (data.from) {
      formatted += `👤 From: ${data.from}\n`;
    }
    
    if (data.to) {
      formatted += `📥 To: ${data.to}\n`;
    }
    
    if (data.date) {
      const emailDate = new Date(data.date).toLocaleString();
      formatted += `📅 Date: ${emailDate}\n`;
    }
    
    formatted += `\n📝 Message Content:\n`;
    formatted += `${'─'.repeat(50)}\n`;
    
    if (data.body) {
      // Clean up HTML tags if present
      const cleanBody = data.body.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
      formatted += `${cleanBody}\n`;
    } else if (data.snippet) {
      formatted += `${data.snippet}\n`;
    } else {
      formatted += `(No message content available)\n`;
    }
    
    formatted += `${'─'.repeat(50)}\n`;
    
    if (data.attachments && data.attachments.length > 0) {
      formatted += `\n📎 Attachments:\n`;
      data.attachments.forEach((attachment, index) => {
        formatted += `   ${index + 1}. ${attachment.filename || 'Unknown'} (${attachment.mimeType || 'Unknown type'})\n`;
      });
    }
    
    if (data.labels && data.labels.length > 0) {
      formatted += `\n🏷️ Labels: ${data.labels.join(', ')}\n`;
    }
    
    return formatted;
  };

  const fetchReply = async () => {
    if (!userEmail) return alert("Authenticate & paste your email first.");
    setLoading(true);
    setReply("");
    try {
      const r = await readLatestReply(userEmail);
      const formatted = formatEmailReply(r.data);
      setReply(formatted);
    } catch (err) {
      console.error(err);
      setReply(err?.response?.data || err.message);
    } finally {
      setLoading(false);
    }
  };

  const formatAnalysisResult = (data) => {
    if (typeof data === "string") return data;
    
    let formatted = `🤖 AI Analysis Results\n\n`;
    
    if (data.intent) {
      formatted += `🎯 Intent: ${data.intent}\n`;
    }
    
    if (data.sentiment) {
      const sentimentEmoji = data.sentiment.toLowerCase() === 'positive' ? '😊' : 
                           data.sentiment.toLowerCase() === 'negative' ? '😟' : '😐';
      formatted += `${sentimentEmoji} Sentiment: ${data.sentiment}\n`;
    }
    
    if (data.confidence) {
      const confidenceBar = '█'.repeat(Math.round(data.confidence * 10));
      formatted += `📊 Confidence: ${data.confidence}% ${confidenceBar}\n`;
    }
    
    if (data.suggestedResponse) {
      formatted += `💡 Suggested Response: ${data.suggestedResponse}\n`;
    }
    
    if (data.keywords && data.keywords.length > 0) {
      formatted += `🔑 Key Topics: ${data.keywords.join(', ')}\n`;
    }
    
    if (data.actionRequired) {
      formatted += `⚡ Action Required: ${data.actionRequired ? 'Yes' : 'No'}\n`;
    }
    
    if (data.summary) {
      formatted += `📄 Summary: ${data.summary}\n`;
    }
    
    return formatted;
  };

  const analyzeReply = async () => {
    if (!reply) return alert("Fetch a reply first.");
    try {
      const r = await interpretReply(reply);
      const formatted = formatAnalysisResult(r.data);
      setIntent(formatted);
    } catch (err) {
      console.error(err);
      setIntent(err?.response?.data || err.message);
    }
  };

  const formatAggregateAnalytics = (data) => {
    if (!data || typeof data === 'string') return data;
    const intents = data.intentCounts || {};
    const details = data.details || [];
    const group = (name) => details.filter(d=>d.intent===name).map(d=>d.from || 'Unknown');
    const totalMsgs = data.messagesAnalyzed || 0;
    const confirms = intents.confirm || 0;
    const declines = intents.decline || 0;
    const tentative = intents.tentative || 0;
    const reschedules = intents.reschedule || 0;
    const unclear = intents.unclear || 0;
    const confirmPct = totalMsgs ? ((confirms / totalMsgs) * 100).toFixed(1) : '0';
    const declinePct = totalMsgs ? ((declines / totalMsgs) * 100).toFixed(1) : '0';
    return {
      attendees: data.attendees || [],
      totalMsgs,
      confirms, declines, tentative, reschedules, unclear,
      confirmPct, declinePct,
      confirmList: group('confirm'),
      declineList: group('decline'),
      tentativeList: group('tentative'),
      rescheduleList: group('reschedule'),
      unclearList: group('unclear')
    };
  };

  const fetchThreadAnalytics = async () => {
    if (!userEmail) return alert("Authenticate first");
    const threadId = localStorage.getItem('last_sent_thread');
    if (!threadId) return alert("No stored threadId. Send a mail first.");
    try {
      const r = await aggregateRepliesByThread(userEmail, threadId);
      setAggregate(r.data);
      setReport(formatAggregateAnalytics(r.data));
    } catch (err) {
      console.error(err);
      setAggregate({ error: err?.response?.data || err.message });
      setReport(null);
    }
  };

  return (
    <section className="card">
      <h2>Read & Analyze Reply</h2>
      <div style={{display:"flex",gap:8}}>
        <button onClick={fetchReply} disabled={loading}>{loading ? "Reading..." : "Read Latest Email"}</button>
        <button onClick={analyzeReply} disabled={!reply}>Analyze Reply</button>
        <button onClick={fetchThreadAnalytics}>This Thread Analytics</button>
      </div>

      {reply && <pre className="result-box">{reply}</pre>}
      {intent && <pre className="result-box">{intent}</pre>}
      {report && !report.error && (
        <div className="analytics">
          <h3 style={{marginTop:0}}>Team Reply Analytics</h3>
          <div className="analytics-grid">
            <div className="stat-card"><div className="stat-label">Messages</div><div className="stat-value">{report.totalMsgs}</div></div>
            <div className="stat-card ok"><div className="stat-label">Confirm</div><div className="stat-value">{report.confirms} ({report.confirmPct}%)</div></div>
            <div className="stat-card err"><div className="stat-label">Decline</div><div className="stat-value">{report.declines} ({report.declinePct}%)</div></div>
            <div className="stat-card warn"><div className="stat-label">Tentative</div><div className="stat-value">{report.tentative}</div></div>
            <div className="stat-card"><div className="stat-label">Reschedule</div><div className="stat-value">{report.reschedules}</div></div>
            <div className="stat-card"><div className="stat-label">Unclear</div><div className="stat-value">{report.unclear}</div></div>
          </div>
          <div className="intent-lists">
            <div><strong>Confirmed:</strong> {report.confirmList.length ? report.confirmList.join(', ') : 'None'}</div>
            <div><strong>Declined:</strong> {report.declineList.length ? report.declineList.join(', ') : 'None'}</div>
            <div><strong>Tentative:</strong> {report.tentativeList.length ? report.tentativeList.join(', ') : 'None'}</div>
            <div><strong>Reschedule:</strong> {report.rescheduleList.length ? report.rescheduleList.join(', ') : 'None'}</div>
            <div><strong>Unclear:</strong> {report.unclearList.length ? report.unclearList.join(', ') : 'None'}</div>
          </div>
          <div className="attendees-line">Attendees Queried: {report.attendees.join(', ')}</div>
        </div>
      )}
      {aggregate && !report && <pre className="result-box">{typeof aggregate === 'string' ? aggregate : JSON.stringify(aggregate, null, 2)}</pre>}
    </section>
  );
}
