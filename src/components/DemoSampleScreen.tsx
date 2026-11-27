import React, { useEffect } from 'react';

export type DemoSlideId = 'architecture' | 'spec' | 'checklist';

interface DemoSampleScreenProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  activeSlide: DemoSlideId;
}

export const DemoSampleScreen: React.FC<DemoSampleScreenProps> = ({ canvasRef, activeSlide }) => {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = 1600;
    canvas.height = 900;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Crisp off-white simulated desktop window
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(0, 0, 1600, 900);

    // Simulated application window frame
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(48, 36, 1504, 828, 14);
    ctx.fill();
    ctx.stroke();

    // Simulated window top bar
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.roundRect(48, 36, 1504, 56, [14, 14, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(48, 92);
    ctx.lineTo(1552, 92);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('DEMO SAMPLE SCREEN — Local Review Canvas (No Remote Partner Connected)', 80, 70);

    ctx.fillStyle = '#64748B';
    ctx.font = '500 14px "JetBrains Mono", monospace';
    ctx.fillText('1600 x 900', 1420, 70);

    if (activeSlide === 'architecture') {
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Payment Webhook & Billing Pipeline v2', 96, 156);

      ctx.fillStyle = '#475569';
      ctx.font = '400 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Use the annotation tools above to sketch feedback, highlight bottlenecks, or drop text notes.', 96, 194);

      const boxes = [
        { x: 110, y: 270, w: 280, h: 140, title: '1. Checkout API', sub: 'Validates cart & creates intent', border: '#2563EB', bg: '#EFF6FF' },
        { x: 470, y: 270, w: 280, h: 140, title: '2. Webhook Queue', sub: 'Idempotent event verification', border: '#0F172A', bg: '#F8FAFC' },
        { x: 830, y: 270, w: 280, h: 140, title: '3. Ledger Writer', sub: 'Double-entry SQL transaction', border: '#16A34A', bg: '#F0FDF4' },
        { x: 1190, y: 270, w: 280, h: 140, title: '4. Receipt Worker', sub: 'PDF invoice & email dispatch', border: '#D97706', bg: '#FFFBEB' },
      ];

      boxes.forEach((b, idx) => {
        ctx.fillStyle = b.bg;
        ctx.strokeStyle = b.border;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(b.title, b.x + 22, b.y + 52);

        ctx.fillStyle = '#475569';
        ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(b.sub, b.x + 22, b.y + 88);

        if (idx < boxes.length - 1) {
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(b.x + b.w + 8, b.y + 70);
          ctx.lineTo(b.x + b.w + 72, b.y + 70);
          ctx.stroke();
        }
      });

      // Details table below
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(110, 470, 1360, 320, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Open Review Questions', 142, 518);

      const rows = [
        ['Retry Policy', 'Exponential backoff (15s, 60s, 5m) with dead-letter queue after 8 attempts', 'Needs Review'],
        ['Idempotency Key', 'Scoped per merchant_id + event_id stored in unique index', 'Approved'],
        ['Partial Refunds', 'Verify proportional tax adjustment on multi-line invoices', 'Open Question'],
        ['Audit Export', 'Monthly CSV snapshot exported directly from immutable ledger rows', 'Scheduled'],
      ];

      rows.forEach((r, i) => {
        const ry = 562 + i * 54;
        ctx.strokeStyle = '#F1F5F9';
        ctx.beginPath();
        ctx.moveTo(142, ry - 22);
        ctx.lineTo(1438, ry - 22);
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(r[0], 142, ry + 8);

        ctx.fillStyle = '#475569';
        ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(r[1], 360, ry + 8);

        ctx.fillStyle = r[2] === 'Approved' ? '#16A34A' : r[2] === 'Needs Review' ? '#DC2626' : '#2563EB';
        ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(r[2], 1280, ry + 8);
      });
    } else if (activeSlide === 'spec') {
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Quarterly Customer Onboarding Flow — Specification', 96, 156);

      ctx.fillStyle = '#475569';
      ctx.font = '400 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Section 2.4: Account Verification & Workspace Provisioning', 96, 194);

      const paragraphs = [
        '1. Workspace Creation: New accounts begin with a single default workspace and invite code.',
        '2. Domain Verification: Optional DNS TXT record check unlocks team-wide SSO sign-in.',
        '3. Billing Thresholds: Trial workspaces retain full annotation and capture export access for 14 days.',
        '4. Data Retention: Completed session archives remain accessible unless explicitly deleted by the owner.',
      ];

      paragraphs.forEach((p, idx) => {
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(96, 250 + idx * 124, 1408, 98, 10);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(p, 128, 306 + idx * 124);
      });
    } else {
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Release Readiness Checklist — v2.4', 96, 156);

      const items = [
        { label: 'Database migration verified on staging snapshot', done: true },
        { label: 'Screen-share stream drops cleanly when native stop button is pressed', done: true },
        { label: 'Confirm PNG captures include text boxes and arrows', done: false },
        { label: 'Verify invoice PDF margin alignment on Letter & A4', done: false },
        { label: 'Sign off with partner before production deployment', done: false },
      ];

      items.forEach((it, idx) => {
        const y = 240 + idx * 104;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(96, y, 1408, 78, 10);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = it.done ? '#16A34A' : '#94A3B8';
        ctx.fillStyle = it.done ? '#16A34A' : '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(128, y + 25, 28, 28, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = it.done ? '#64748B' : '#0F172A';
        ctx.font = '500 19px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(it.label, 180, y + 46);
      });
    }
  }, [activeSlide, canvasRef]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full object-contain block bg-slate-100"
    />
  );
};
