
import { useEffect, useState } from "react";
import "./App.css";

function App() {
  const [message, setMessage] = useState("Connecting...");
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    async function checkBackend() {
      try {
        const response = await fetch(
          "http://localhost:5000/api/health"
        );

        if (!response.ok) {
          throw new Error("Backend request failed");
        }

        const data = await response.json();

        setMessage(data.message);
        setStatus("connected");
      } catch (error) {
        console.error(error);
        setMessage("Unable to connect to backend");
        setStatus("error");
      }
    }

    checkBackend();
  }, []);

  return (
    <div className="app-container">
      <div className="status-card">
        <div className="app-icon">✚</div>

        <h1>AI Medical Report Assistant</h1>

        <p className="subtitle">
          Intelligent Medical Report Understanding
        </p>

        <div className={`connection-status ${status}`}>
          <span className="status-dot"></span>
          {message}
        </div>

        <p className="footer-text">
          React + Node.js + Express
        </p>
      </div>
    </div>
  );
}

export default App;
