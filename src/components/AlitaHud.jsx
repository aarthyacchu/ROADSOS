import { useEffect, useState } from "react";
import { Mic } from "lucide-react";
import "./alita-hud.css";

const TICKS = Array.from({ length: 60 });
const OUTER_LABELS = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
];
const DATA_BLOCKS = [
  { label: "PWR", value: "98%" },
  { label: "GPS", value: "LOCKED" },
  { label: "NET", value: "5G·LTE" },
  { label: "OBD", value: "ONLINE" },
  { label: "SIG", value: "-67 dBm" },
  { label: "TMP", value: "32°C" },
];

export default function AlitaHud({ onActivate }) {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Handle Space key and core button click
  useEffect(() => {
    const onKey = (e) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        onActivate?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onActivate]);

  const stamp = time.toLocaleTimeString("en-US", { hour12: false });

  const handleCoreClick = () => {
    onActivate?.();
  };

  return (
    <div className="alita-root">
      <div className="alita-vignette" />
      <div className="alita-grid" />

      <CornerBrackets />

      {/* top bar */}
      <div className="alita-topbar">
        <div className="alita-topbar-left">
          <span className="alita-dot-pulse" />
          ALITA · MK·VII
        </div>
        <div className="alita-topbar-right">
          <span>T+ {stamp}</span>
          <span className="alita-muted">SYS · NOMINAL</span>
        </div>
      </div>

      {/* side data */}
      <div className="alita-side alita-side-left">
        {DATA_BLOCKS.slice(0, 3).map((d) => (
          <DataChip key={d.label} {...d} />
        ))}
      </div>
      <div className="alita-side alita-side-right">
        {DATA_BLOCKS.slice(3).map((d) => (
          <DataChip key={d.label} align="right" {...d} />
        ))}
      </div>

      {/* central reactor */}
      <div className="alita-reactor">
        {/* outermost label ring */}
        <Ring size={100} className="alita-spin-slower">
          <svg viewBox="0 0 100 100" className="alita-svg-fill">
            <defs>
              <path
                id="outerCircle"
                d="M 50,50 m -46,0 a 46,46 0 1,1 92,0 a 46,46 0 1,1 -92,0"
                fill="none"
              />
            </defs>
            <text fill="var(--jarvis-red)" fontSize="2.4" fontFamily="monospace" letterSpacing="2">
              <textPath href="#outerCircle">
                {OUTER_LABELS.join("  ·  ") + "  ·  "}
              </textPath>
            </text>
          </svg>
        </Ring>

        {/* tick ring */}
        <Ring size={88}>
          <div className="alita-ticks">
            {TICKS.map((_, i) => (
              <div
                key={i}
                className="alita-tick-slot"
                style={{ transform: `rotate(${i * 6}deg)` }}
              >
                <div className={i % 5 === 0 ? "alita-tick-major" : "alita-tick-minor"} />
              </div>
            ))}
          </div>
        </Ring>

        <Ring size={78} className="alita-spin-slow">
          <div className="alita-ring-dashed" />
          <Notches count={12} />
        </Ring>

        <Ring size={66} className="alita-spin-reverse">
          <div className="alita-ring-solid" />
          <Notches count={6} long />
        </Ring>

        {/* scanning sweep */}
        <Ring size={58}>
          <div className="alita-scan">
            <div className="alita-scan-cone" />
          </div>
          <div className="alita-ring-solid-strong" />
        </Ring>

        {/* pulse rings */}
        <span className="alita-pulse-ring" />
        <span className="alita-pulse-ring alita-pulse-ring-2" />
        <span className="alita-pulse-ring alita-pulse-ring-3" />

        {/* core mic */}
        <button
          className="alita-core"
          aria-label="Activate Alita"
          onClick={handleCoreClick}
        >
          <Mic className="alita-mic-icon" />
          <span className="alita-core-outer" />
        </button>

        {/* labels above mic */}
        <div className="alita-labels-above">
          <div className="alita-label-small alita-flicker">ROAD · SOS</div>
          <h1 className="alita-title">ALITA</h1>
        </div>

        {/* instructions below */}
        <div className="alita-labels-below">
          Say <span className="alita-accent">"Drive mode on"</span>{" "}
          <span className="alita-foreground-dim">to activate Alita</span>
          <div className="alita-kbd-line">
            or press <kbd className="alita-kbd">Space</kbd>
          </div>
        </div>
      </div>

      {/* bottom bar */}
      <div className="alita-bottombar">
        <div className="alita-muted">
          <span className="alita-dot-static" />
          SYSTEM STANDBY
        </div>
        <div className="alita-diag">
          DIAG · 00:00:{String(time.getSeconds()).padStart(2, "0")}
        </div>
        <div className="alita-listening">
          <span className="alita-dot-listening" />
          <Bars />
          <span className="alita-listening-text">LISTENING</span>
        </div>
      </div>
    </div>
  );
}

function Ring({ size, className = "", children }) {
  return (
    <div
      className={`alita-ring ${className}`}
      style={{ width: `${size}%`, height: `${size}%` }}
    >
      {children}
    </div>
  );
}

function Notches({ count, long = false }) {
  return (
    <div className="alita-ticks">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="alita-tick-slot"
          style={{ transform: `rotate(${(360 / count) * i}deg)` }}
        >
          <div className={long ? "alita-notch-long" : "alita-notch-short"} />
        </div>
      ))}
    </div>
  );
}

function CornerBrackets() {
  return (
    <>
      <div className="alita-corner alita-corner-tl" />
      <div className="alita-corner alita-corner-tr" />
      <div className="alita-corner alita-corner-bl" />
      <div className="alita-corner alita-corner-br" />
    </>
  );
}

function DataChip({ label, value, align = "left" }) {
  return (
    <div className={`alita-chip ${align === "right" ? "alita-chip-right" : ""}`}>
      <span className="alita-chip-label">{label}</span>
      <span className="alita-chip-value">{value}</span>
    </div>
  );
}

function Bars() {
  return (
    <div className="alita-bars">
      {[3, 6, 4, 8, 5].map((h, i) => (
        <span
          key={i}
          className="alita-bar"
          style={{ height: `${h}px`, animationDelay: `${i * 0.1}s` }}
        />
      ))}
    </div>
  );
}
