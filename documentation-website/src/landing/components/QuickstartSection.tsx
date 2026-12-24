import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { PhCheck, PhCopy } from './Icons';

interface CommandBlock {
  label: string;
  command: string;
}

const QUICKSTART_COMMANDS: CommandBlock[] = [
  {
    label: '1. Configure environment, pull GHCR images & start core stack',
    command: `cp .env.example .env
docker compose -f docker-compose.ghcr.yml pull
docker compose -f docker-compose.ghcr.yml up -d`,
  },
  {
    label: 'Or build & run locally from source',
    command: `docker compose --profile core up --build -d`,
  },
  {
    label: '2. Connect an app via OpenTelemetry (OTLP/HTTP :4318)',
    command: `export OTEL_EXPORTER_OTLP_ENDPOINT="http://localhost:4318"
export OTEL_EXPORTER_OTLP_PROTOCOL="http/protobuf"
export OTEL_SERVICE_NAME="order-service"`,
  },
  {
    label: 'Or configure Prometheus pull targets in .env',
    command: `AEGIS_SCRAPE_TARGETS="order-service:8080/metrics,payment-service:8081/metrics"
AEGIS_SCRAPE_INTERVAL_SEC=2`,
  },
];

const INTEGRATIONS = [
  {
    name: 'OpenTelemetry OTLP/HTTP',
    detail: 'Port 4318 (/v1/traces, /v1/metrics, /v1/logs) using service.name',
  },
  {
    name: 'Prometheus /metrics',
    detail: 'Pull scraper with metric_mapping.yaml, Docker & K8s label discovery',
  },
  {
    name: 'Docker Adapter',
    detail: 'Real restart and scale via Docker Compose or local Docker CLI',
  },
  {
    name: 'Signed HTTP Webhooks',
    detail: 'HMAC-SHA256 (X-Aegis-Signature) POST {base}/aegis/actions/{type}',
  },
  {
    name: 'PostgreSQL',
    detail: 'Argon2id credentials, active sessions, API keys, append only audit logs',
  },
  {
    name: 'Example Fixtures',
    detail: 'Optional 3 service mini mesh and 10 node ShopKart fixtures',
  },
];

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const QuickstartSection: React.FC = () => {
  const prefersReduced = useReducedMotion();
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <section id="quickstart" className="border-b border-[#272727] bg-[#000000]">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-8 section-pad">
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 32 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6, ease: EASE_OUT }}
          className="max-w-[680px] mb-12"
        >
          <p className="caption-3 font-mono uppercase tracking-[0.16em] text-white mb-2">
            Quickstart
          </p>
          <h2 className="heading-3 text-white">
            Run locally with Docker Compose.
          </h2>
          <p className="mt-3 body-3 text-[#A1A1AA]">
            Start the API Gateway (<code className="font-mono text-white">:8000</code>),
            OTLP intake (<code className="font-mono text-white">:4318</code>),
            Python ML engine (<code className="font-mono text-white">:50051</code>),
            Recovery Engine (<code className="font-mono text-white">:8092</code>),
            and Web Dashboard (<code className="font-mono text-white">:5173</code>).
          </p>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-4">
            {QUICKSTART_COMMANDS.map((item, idx) => (
              <div
                key={item.label}
                className="rounded-2xl border border-[#272727] bg-[#181818] overflow-hidden card-hover"
              >
                <div className="px-4 py-2.5 border-b border-[#272727] flex items-center justify-between gap-2">
                  <span className="caption-5 font-medium text-[#A1A1AA]">
                    {item.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(item.command, idx)}
                    className="inline-flex items-center gap-1.5 caption-5 font-mono text-[#A1A1AA] hover:text-white transition-colors duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded px-1.5 py-0.5"
                    aria-label={`Copy ${item.label}`}
                  >
                    {copiedIdx === idx ? (
                      <>
                        <PhCheck className="w-3.5 h-3.5 text-[#73BF69]" />
                        <span className="text-[#73BF69]">Copied</span>
                      </>
                    ) : (
                      <>
                        <PhCopy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 caption-5 sm:text-xs font-mono text-white overflow-x-auto leading-relaxed">
                  <code>{item.command}</code>
                </pre>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#272727] bg-[#181818] p-5">
            <h3 className="title-4 text-white mb-1">
              Supported Integrations
            </h3>
            <p className="caption-5 text-[#A1A1AA] mb-4">
              Implemented in the control plane and recovery adapters.
            </p>
            <div className="space-y-3">
              {INTEGRATIONS.map((item) => (
                <div
                  key={item.name}
                  className="rounded-lg border border-[#272727] bg-[#000000] p-3"
                >
                  <div className="caption-5 font-mono font-medium text-white">
                    {item.name}
                  </div>
                  <div className="caption-5 text-[#A1A1AA] mt-0.5 leading-relaxed">
                    {item.detail}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
