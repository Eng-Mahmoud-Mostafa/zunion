import { creatorName as orderCreatedBy } from "../lib/creatorName";
import { publishProductionChange, subscribeProductionChanges } from "../lib/productionSync";
import { useEffect, useMemo, useState } from "react";
import { DraggableDialog } from "../components/DraggableDialog";
import { pollWhileVisible } from "../lib/polling";
import { ErrorPanel, LoadingPanel, MachineRecord, Order, Session, backendJson, orderFromApi } from "./shared";

export type MachineAssignment = {
  id: string;
  order_id: string;
  machine_name: string;
  position: number;
};

export type MachineDistModal =
  | { kind: "add"; machine: string; position: number }
  | { kind: "edit"; assignmentId: string; machine: string };

export function MachineDistributionPage({ orders, session, machines, onMachinesChanged, onOrderClick, onDirtyChange }: { orders: Order[]; session: Session; machines: MachineRecord[]; onMachinesChanged?: () => void; onOrderClick?: (orderId: string) => void; onDirtyChange?: (dirty: boolean) => void }) {
  const [assignments, setAssignments] = useState<MachineAssignment[]>([]);
  const [savedMachines, setSavedMachines] = useState<MachineRecord[] | null>(null);
  const knownMachines = savedMachines ?? machines;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [addModal, setAddModal] = useState<Extract<MachineDistModal, { kind: "add" }> | null>(null);
  const [editModal, setEditModal] = useState<Extract<MachineDistModal, { kind: "edit" }> | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRemoveMode, setConfirmRemoveMode] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [distributionOrders, setDistributionOrders] = useState<Order[]>([]);
  useEffect(() => {
    let active = true;
    let generation = 0;
    const refresh = async () => {
      const request = ++generation;
      try {
        const data = await backendJson<{assignments:MachineAssignment[];orders:Record<string,unknown>[];machines?:MachineRecord[]}> ("/api/machine-assignments");
        if (!active || request !== generation) return;
        setAssignments(data.assignments);
        if(data.machines) setSavedMachines(data.machines);
        setDistributionOrders(data.orders.map(orderFromApi));
        setLoadError("");
      } catch(error) { if(active && request===generation) setLoadError(error instanceof Error ? error.message : "تعذر تحميل توزيع المكن"); }
      finally {if(active) setLoading(false);}
    };
    void refresh();
    const unsubscribe = subscribeProductionChanges(({completedOrderId}) => {
      if(completedOrderId) {
        setAssignments(current=>{
          const machine=current.find(a=>a.order_id===completedOrderId)?.machine_name;
          let position=0;
          return current.filter(a=>a.order_id!==completedOrderId).sort((a,b)=>a.position-b.position).map(a=>a.machine_name===machine?{...a,position:++position}:a);
        });
        setDistributionOrders(current=>current.filter(o=>o.id!==completedOrderId));
        setSelectedOrderId(current=>current===completedOrderId?null:current);
      }
      void refresh();
    });
    const stopPolling = pollWhileVisible(refresh,30_000);
    return () => {active=false;generation++;unsubscribe();stopPolling();};
  }, []);

  const boardMachines = useMemo(() => {
    const displayed = knownMachines.filter(m=>m.active || assignments.some(a=>a.machine_name.trim().toLowerCase()===m.name.trim().toLowerCase()));
    return [...displayed].sort((a,b)=>a.position-b.position).map(m=>m.name).reverse();
  }, [knownMachines,assignments]);
  const byMachine: Partial<Record<string, Map<number, MachineAssignment>>> = {};
  for (const machine of boardMachines) byMachine[machine] = new Map();
  for (const assignment of assignments) {
    const bucket = byMachine[assignment.machine_name];
    if (bucket) bucket.set(Number(assignment.position || 0), assignment);
  }
  const rowCount = Math.max(3, ...assignments.map(assignment => Number(assignment.position) + 1));
  const assignedOrderIds = useMemo(() => new Set(assignments.map((a) => a.order_id)), [assignments]);
  const orderById = useMemo(() => new Map(distributionOrders.map((o) => [o.id, o])), [distributionOrders]);
  useEffect(()=>{
    if(selectedOrderId && (!distributionOrders.some(o=>o.id===selectedOrderId) || assignments.some(a=>a.order_id===selectedOrderId))) setSelectedOrderId(null);
    if(editModal && !assignments.some(a=>a.id===editModal.assignmentId)){setEditModal(null);setMoveTarget("");setConfirmRemoveMode(false);}
  },[distributionOrders,assignments,selectedOrderId,editModal]);

  function machineQueue(machine: string): MachineAssignment[] {
    return assignments
      .filter((a) => a.machine_name === machine)
      .sort((a, b) => (Number(a.position || 0)) - (Number(b.position || 0)));
  }

  // The "add" and "edit" windows are independent floating windows; either can
  // stay open while the other is used.
  function openAdd(machine: string, position: number) {
    // Re-targeting an open add window keeps the order already picked in it.
    if (!addModal) {
      setSearchQuery("");
      setSelectedOrderId(null);
    }
    setErr("");
    setMsg("");
    setAddModal({ kind: "add", machine, position });
  }

  function openEdit(assignmentId: string, machine: string) {
    if (editModal && editModal.assignmentId !== assignmentId && moveTarget && moveTarget !== editModal.machine) {
      setErr("احفظ أو أغلق نافذة تعديل التوزيع المفتوحة أولاً");
      return;
    }
    if (editModal?.assignmentId === assignmentId) return;
    setMoveTarget(machine);
    setConfirmRemoveMode(false);
    setErr("");
    setMsg("");
    setEditModal({ kind: "edit", assignmentId, machine });
  }

  function closeAddModal() {
    setAddModal(null);
  }

  function closeEditModal() {
    setEditModal(null);
    setConfirmRemoveMode(false);
  }

  async function confirmAdd(): Promise<boolean> {
    const modal = addModal;
    if (!modal || modal.kind !== "add" || !selectedOrderId || !modal.machine || busy || !distributionOrders.some(o=>o.id===selectedOrderId) || assignedOrderIds.has(selectedOrderId)) return false;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const {assignment} = await backendJson<{ assignment: MachineAssignment }>("/api/machine-assignments", {
        method: "POST",
        body: JSON.stringify({ order_id: selectedOrderId, machine_name: modal.machine, position: modal.position }),
      });
      setAssignments(current => [...current.filter(a=>a.id!==assignment.id),assignment]);
      publishProductionChange();
      setMsg(`تم بحمد الله توزيع الأوردر على ${modal.machine}`);
      setAddModal(null);
      return true;
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذر حفظ التوزيع");
      publishProductionChange();
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmMove(): Promise<boolean> {
    const modal = editModal;
    if (!modal || modal.kind !== "edit") return false;
    if (!moveTarget || moveTarget === modal.machine || busy) return false;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const data = await backendJson<{ assignment: MachineAssignment }>(`/api/machine-assignments/${encodeURIComponent(modal.assignmentId)}`, {
        method: "PATCH",
        body: JSON.stringify({ machine_name: moveTarget }),
      });
      setAssignments((current) => current.map((a) => (a.id === data.assignment.id ? data.assignment : a)));
      publishProductionChange();
      setEditModal({ kind: "edit", assignmentId: data.assignment.id, machine: data.assignment.machine_name });
      setMoveTarget(data.assignment.machine_name);
      setMsg(`تم بحمد الله نقل الأوردر إلى ${data.assignment.machine_name}`);
      return true;
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذر نقل الأوردر");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function reorderStep(assignmentId: string, direction: -1 | 1) {
    if (busy) return;
    const assignment = assignments.find((a) => a.id === assignmentId);
    if (!assignment) return;
    const queue = machineQueue(assignment.machine_name);
    const index = queue.findIndex((item) => item.id === assignmentId);
    if (index < 0) return;
    const target = index + direction;
    if (target < 0 || target >= queue.length) return;
    const ids = queue.map((item) => item.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await backendJson("/api/machine-assignments/reorder", {
        method: "PATCH",
        body: JSON.stringify({ machine_name: assignment.machine_name, ids }),
      });
      setAssignments((current) => current.map((a) => {
        if (a.machine_name !== assignment.machine_name) return a;
        const idx = ids.indexOf(a.id);
        return idx >= 0 ? { ...a, position: idx + 1 } : a;
      }));
      setMsg("تم بحمد الله ترتيب الطابور");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذر ترتيب الطابور");
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    const modal = editModal;
    if (!modal || modal.kind !== "edit" || busy) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await backendJson(`/api/machine-assignments/${encodeURIComponent(modal.assignmentId)}`, { method: "DELETE" });
      setAssignments((current) => current.filter((a) => a.id !== modal.assignmentId));
      publishProductionChange();
      setMsg("تمت بحمد الله إزالة الأوردر من الجدول (الأوردر نفسه لم يُحذف)");
      setEditModal(null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "تعذر إزالة الأوردر");
    } finally {
      setBusy(false);
    }
  }

  const boardDirty = Boolean(addModal && selectedOrderId) || Boolean(editModal && moveTarget && moveTarget !== editModal.machine);
  useEffect(() => { onDirtyChange?.(boardDirty); }, [boardDirty, onDirtyChange]);

  function renderAddModal() {
    const modal = addModal;
    if (!modal) return null;
    const query = searchQuery.trim();
    const eligible = distributionOrders.filter(order => !assignedOrderIds.has(order.id));
    const matches = eligible.filter((order) => !query || order.order_number.includes(query)).slice(0, 20);
    const selectedOrder = eligible.find(order => order.id === selectedOrderId);
    return (
      <DraggableDialog
        dialogClassName="md-modal md-add-modal"
        headClassName="md-modal-head"
        closeClassName="ws-modal-close md-modal-close"
        ariaLabel="إضافة أوردر"
        onClose={closeAddModal}
        dirty={Boolean(selectedOrderId)}
        onSave={confirmAdd}
        title={<h3 className="md-modal-title">إضافة أوردر</h3>}
      >
          <input className="md-search-input" autoFocus aria-label="ابحث برقم الأوردر" placeholder="ابحث برقم الأوردر" value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setSelectedOrderId(null); }} />
          <div className="md-search-list">
            {matches.length === 0 ? (
              <div className="md-search-empty">{query ? "لا توجد نتائج" : "أرقام الأوردرات المتاحة (من غير المُوزّعة)"}</div>
            ) : matches.map((order) => (
              <button key={order.id} type="button" className={`md-search-hit${selectedOrderId === order.id ? " md-search-hit-selected" : ""}`} onClick={() => setSelectedOrderId(order.id)}>
                <span className="md-hit-num">{order.order_number}</span>
                <span className="md-hit-type">{order.order_type || order.productName || ""}</span>
                <span className="md-hit-client">{order.client_name}</span>
              </button>
            ))}
          </div>
          {err && <div className="md-status-err" role="alert">{err}</div>}
          <div className="md-modal-actions">
            <button type="button" className="md-btn md-btn-primary" disabled={!selectedOrder || !modal.machine || busy} onClick={confirmAdd}>حفظ</button>
            <button type="button" className="md-btn md-btn-flat" disabled={busy} onClick={closeAddModal}>إلغاء</button>
          </div>
          {busy && <div className="md-modal-status">جارِ الحفظ…</div>}
      </DraggableDialog>
    );
  }

  function renderEditModal() {
    const modal = editModal;
    if (!modal) return null;
    const assignment = assignments.find((a) => a.id === modal.assignmentId);
    if (!assignment) return null;
    const queue = machineQueue(assignment.machine_name);
    const index = queue.findIndex((item) => item.id === assignment.id);
    const order = orderById.get(assignment.order_id);
    return (
      <DraggableDialog
        dialogClassName="md-modal"
        headClassName="md-modal-head"
        closeClassName="ws-modal-close md-modal-close"
        ariaLabel="تعديل توزيع المكن"
        onClose={closeEditModal}
        dirty={Boolean(moveTarget) && moveTarget !== assignment.machine_name}
        onSave={confirmMove}
        title={<h3 className="md-modal-title">تعديل توزيع المكن</h3>}
      >
          <div className="md-edit-order">
            <div className="md-line md-line-num">{order?.order_number ?? assignment.order_id}</div>
            <div className="md-line">{order?.order_type || order?.productName || ""}</div>
            <div className="md-line">{order?.client_name || ""}</div>
            <div className="md-line order-creator-cell">أُضيف بواسطة: {order ? orderCreatedBy(order) : "مستخدم غير معروف"}</div>
          </div>
          <div className="md-field">
            <label>نقل إلى مكنة:</label>
            <select value={moveTarget} onChange={(e) => setMoveTarget(e.target.value)}>
              {boardMachines.map((machine) => <option key={machine} value={machine}>{machine}</option>)}
            </select>
          </div>
          <div className="md-field">
            <label>الترتيب في طابور {assignment.machine_name}:</label>
            <div className="md-reorder-row">
              <button type="button" className="md-btn" disabled={busy || index <= 0} onClick={() => reorderStep(assignment.id, -1)}>تحريك لأعلى</button>
              <button type="button" className="md-btn" disabled={busy || index >= queue.length - 1} onClick={() => reorderStep(assignment.id, 1)}>تحريك لأسفل</button>
            </div>
          </div>
          <div className="md-modal-actions">
            <button type="button" className="md-btn md-btn-primary" disabled={busy || !moveTarget || moveTarget === assignment.machine_name} onClick={confirmMove}>حفظ</button>
            <button type="button" className="md-btn md-btn-danger" disabled={busy} onClick={() => { if (!confirmRemoveMode) setConfirmRemoveMode(true); else void confirmRemove(); }}>
              {confirmRemoveMode ? "تأكيد الإزالة" : "إزالة من الجدول"}
            </button>
            <button type="button" className="md-btn md-btn-flat" disabled={busy} onClick={closeEditModal}>إلغاء</button>
          </div>
          {order?.order_number && (
            <button type="button" className="md-btn md-btn-open" disabled={busy} onClick={() => onOrderClick?.(order.id)}>فتح الأوردر</button>
          )}
          {busy && <div className="md-modal-status">جارِ الحفظ…</div>}
      </DraggableDialog>
    );
  }

  if (loading && assignments.length === 0) return <LoadingPanel />;
  if (loadError && assignments.length === 0) return <ErrorPanel message={loadError} />;

  return (
    <div className="md-screen">
      <div className="md-band">ده توزيع الشغل على المكن</div>
      {(msg || err) && (
        <div className="md-status">
          {msg && <div className="md-status-ok">{msg}</div>}
          {err && <div className="md-status-err">{err}</div>}
        </div>
      )}
      {boardMachines.length===0 && <p className="notice">لا توجد ماكينات فعالة محفوظة. يمكن للمستخدم المصرح له إضافة ماكينة من الإعدادات ← الماكينات.</p>}
      {assignments.some(a=>!knownMachines.some(m=>m.name.trim().toLowerCase()===a.machine_name.trim().toLowerCase())) && <p className="md-status-err" role="alert">توجد أوردرات نشطة مرتبطة بمكنة غير مسجلة. راجع سجل التوزيع قبل إدارة الماكينات.</p>}
      <div className="md-board-wrap">
        <table className="md-table" dir="rtl">
          <thead>
            <tr>
              {boardMachines.map((machine) => <th key={machine} className="md-head">{machine}{knownMachines.find(m=>m.name===machine)?.active===false && <small> (معطّلة — انقل الأوردرات النشطة)</small>}</th>)}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rowCount }, (_, index) => {
              const position = index + 1;
              return (
                <tr key={position}>
                  {boardMachines.map((machine) => {
                    const assignment = byMachine[machine]?.get(position);
                    const order = assignment ? orderById.get(assignment.order_id) : undefined;
                    if (assignment && order) {
                      return (
                        <td key={machine} className="md-cell md-cell-filled" data-assignment-order-id={order.id} data-machine-name={machine} data-queue-position={position} onClick={() => openEdit(assignment.id, machine)}>
                          <div className="md-cell-lines">
                            <div className="md-line md-line-num">{order.order_number}</div>
                            <div className="md-line">{order.order_type || order.productName || ""}</div>
                            <div className="md-line">{order.client_name}</div>
                            <div className="md-line order-creator-cell">أُضيف بواسطة: {orderCreatedBy(order)}</div>
                          </div>
                          <span className="md-open-hint">تعديل / نقل / إزالة</span>
                        </td>
                      );
                    }
                    if (assignment) {
                      return <td key={machine} className="md-cell md-cell-orphan">—</td>;
                    }
                    return (
                      <td key={machine} className="md-cell md-cell-empty" data-machine-name={machine} data-queue-position={position} onClick={() => openAdd(machine, position)}>
                        <span className="md-add-hint">+ إضافة</span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {renderAddModal()}
      {renderEditModal()}
    </div>
  );
}
