import { useEffect, useState } from 'react';
import type { Category, Order } from '../types';
import { store } from '../store';
import { Button, Field, Modal, Toggle } from './ui';

const CATEGORIES: Category[] = ['名片', '不干胶', '吊牌', '卡片', '其他'];

export interface OrderFormValue {
  id?: string;
  code: string;
  customer: string;
  product: string;
  category: Category;
  widthMm: string;
  heightMm: string;
  quantity: string;
  bleedMm: string;
  rotateAllowed: boolean;
  included: boolean;
  note: string;
}

function fromOrder(o: Order): OrderFormValue {
  return {
    id: o.id,
    code: o.code,
    customer: o.customer,
    product: o.product,
    category: o.category,
    widthMm: String(o.widthMm),
    heightMm: String(o.heightMm),
    quantity: String(o.quantity),
    bleedMm: String(o.bleedMm),
    rotateAllowed: o.rotateAllowed,
    included: o.included,
    note: o.note ?? '',
  };
}

function blank(): OrderFormValue {
  const d = new Date();
  const stamp = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate(),
  ).padStart(2, '0')}`;
  return {
    code: `DD-${stamp}-${Math.floor(100 + Math.random() * 900)}`,
    customer: '',
    product: '',
    category: '名片',
    widthMm: '90',
    heightMm: '54',
    quantity: '100',
    bleedMm: '2',
    rotateAllowed: true,
    included: true,
    note: '',
  };
}

export default function OrderFormModal({
  open,
  order,
  onClose,
}: {
  open: boolean;
  order: Order | null;
  onClose: () => void;
}) {
  const [form, setForm] = useState<OrderFormValue>(blank());
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setForm(order ? fromOrder(order) : blank());
      setErrors({});
    }
  }, [open, order]);

  const set = <K extends keyof OrderFormValue>(key: K, value: OrderFormValue[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = () => {
    const e: Record<string, string> = {};
    const w = parseFloat(form.widthMm);
    const h = parseFloat(form.heightMm);
    const q = parseInt(form.quantity, 10);
    const b = parseFloat(form.bleedMm);
    if (!form.code.trim()) e.code = '请填写订单编号';
    if (!form.customer.trim()) e.customer = '请填写客户名称';
    if (!form.product.trim()) e.product = '请填写产品名称';
    if (!Number.isFinite(w) || w <= 0 || w > 2000) e.widthMm = '成品宽需在 0~2000mm 之间';
    if (!Number.isFinite(h) || h <= 0 || h > 2000) e.heightMm = '成品高需在 0~2000mm 之间';
    if (!Number.isFinite(q) || q <= 0 || q > 1_000_000) e.quantity = '数量需为 1~1,000,000 的整数';
    if (!Number.isFinite(b) || b < 0 || b > 20) e.bleedMm = '出血需在 0~20mm 之间';
    else if (Number.isFinite(w) && Number.isFinite(h) && b * 2 >= Math.min(w, h))
      e.bleedMm = '每边出血不能大于成品短边的一半';
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    const id = form.id ?? `o-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;
    const saved: Order = {
      id,
      code: form.code.trim(),
      customer: form.customer.trim(),
      product: form.product.trim(),
      category: form.category,
      widthMm: Math.round(w * 10) / 10,
      heightMm: Math.round(h * 10) / 10,
      quantity: q,
      bleedMm: Math.round(b * 10) / 10,
      rotateAllowed: form.rotateAllowed,
      included: form.included,
      note: form.note.trim() || undefined,
    };
    store.upsertOrder(saved);
    onClose();
  };

  return (
    <Modal
      open={open}
      title={order ? `编辑订单 · ${order.code}` : '新增订单'}
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" onClick={submit}>
            {order ? '保存并重新拼版' : '加入订单列表并拼版'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="订单编号" error={errors.code}>
          <input
            className="input"
            value={form.code}
            onChange={(e) => set('code', e.target.value)}
            placeholder="如 MD-2612-001"
          />
        </Field>
        <Field label="客户名称" error={errors.customer}>
          <input
            className="input"
            value={form.customer}
            onChange={(e) => set('customer', e.target.value)}
            placeholder="如 城南香满楼"
          />
        </Field>
        <Field label="产品名称" error={errors.product}>
          <input
            className="input"
            value={form.product}
            onChange={(e) => set('product', e.target.value)}
            placeholder="如 铜版纸名片 90×54"
          />
        </Field>
        <Field label="产品类别">
          <select
            className="input"
            value={form.category}
            onChange={(e) => set('category', e.target.value as Category)}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="成品宽 (mm)" error={errors.widthMm}>
          <input
            className="input"
            type="number"
            min={1}
            step={0.1}
            value={form.widthMm}
            onChange={(e) => set('widthMm', e.target.value)}
          />
        </Field>
        <Field label="成品高 (mm)" error={errors.heightMm}>
          <input
            className="input"
            type="number"
            min={1}
            step={0.1}
            value={form.heightMm}
            onChange={(e) => set('heightMm', e.target.value)}
          />
        </Field>
        <Field label="订单数量（件）" error={errors.quantity}>
          <input
            className="input"
            type="number"
            min={1}
            step={1}
            value={form.quantity}
            onChange={(e) => set('quantity', e.target.value)}
          />
        </Field>
        <Field label="每边出血 (mm)" error={errors.bleedMm} hint="四周各留">
          <input
            className="input"
            type="number"
            min={0}
            step={0.5}
            value={form.bleedMm}
            onChange={(e) => set('bleedMm', e.target.value)}
          />
        </Field>
        <div className="form-checks">
          <Toggle
            checked={form.rotateAllowed}
            onChange={(v) => set('rotateAllowed', v)}
            label="允许旋转 90° 拼放"
            title="不勾选则该订单方向固定，自动拼版和手动操作都不能转"
          />
          <Toggle
            checked={form.included}
            onChange={(v) => set('included', v)}
            label="纳入本批拼版"
          />
        </div>
        <Field label="备注（可选）" >
          <input
            className="input"
            value={form.note}
            onChange={(e) => set('note', e.target.value)}
            placeholder="如 两面印刷、模切、加急……"
          />
        </Field>
      </div>
    </Modal>
  );
}
