#include "coin_inventory_core.h"

#include <limits>

namespace coin_bench {

void Controller::begin() {
  ready_ = false;
  audit_required_ = true;
  reconcile_required_ = false;
  storage_ok_ = false;
  record_ = {};

  Record loaded{};
  switch (store_.load(loaded)) {
    case LoadResult::Loaded:
      record_ = loaded;
      storage_ok_ = true;
      reconcile_required_ = loaded.pending_txid != 0;
      break;
    case LoadResult::Empty:
      storage_ok_ = true;
      break;
    case LoadResult::Error:
      reconcile_required_ = true;
      break;
  }
}

Result Controller::save(const Record& next) {
  if (!store_.save(next)) {
    ready_ = false;
    storage_ok_ = false;
    reconcile_required_ = true;
    return Result::StorageFault;
  }
  record_ = next;
  storage_ok_ = true;
  return Result::Ok;
}

Result Controller::count(uint32_t actual_stock) {
  ready_ = false;
  if (!storage_ok_) return Result::StorageFault;
  if (record_.pending_txid != 0 || reconcile_required_)
    return Result::ReconcileRequired;

  Record next = record_;
  next.stock = actual_stock;
  next.counted = true;
  const Result result = save(next);
  if (result == Result::Ok) audit_required_ = false;
  return result;
}

Result Controller::reconcile(uint32_t actual_stock) {
  ready_ = false;
  Record next = record_;
  next.stock = actual_stock;
  next.pending_txid = 0;
  next.counted = true;
  const Result result = save(next);
  if (result == Result::Ok) {
    audit_required_ = false;
    reconcile_required_ = false;
  }
  return result;
}

Result Controller::arm() {
  ready_ = false;
  if (!storage_ok_) return Result::StorageFault;
  if (record_.pending_txid != 0) return Result::Pending;
  if (reconcile_required_) return Result::ReconcileRequired;
  if (audit_required_) return Result::AuditRequired;
  if (!record_.counted) return Result::StockUnknown;
  if (record_.stock == 0) return Result::OutOfStock;
  ready_ = true;
  return Result::Ok;
}

Result Controller::coin() {
  if (record_.pending_txid != 0) {
    ready_ = false;
    reconcile_required_ = true;
    return Result::Pending;
  }
  if (!ready_) {
    reconcile_required_ = true;
    return Result::UnexpectedCoin;
  }
  ready_ = false;
  if (!storage_ok_) return Result::StorageFault;
  if (record_.stock == 0) return Result::OutOfStock;
  if (record_.last_txid == std::numeric_limits<uint64_t>::max()) {
    reconcile_required_ = true;
    return Result::TxidExhausted;
  }

  Record next = record_;
  next.pending_txid = ++next.last_txid;
  return save(next);
}

Result Controller::drop() {
  ready_ = false;
  if (record_.pending_txid == 0) {
    reconcile_required_ = true;
    return Result::NoPending;
  }
  if (!storage_ok_) return Result::StorageFault;
  if (audit_required_ || reconcile_required_)
    return Result::ReconcileRequired;
  if (record_.stock == 0) {
    reconcile_required_ = true;
    return Result::OutOfStock;
  }

  Record next = record_;
  --next.stock;
  next.completed_txid = next.pending_txid;
  next.pending_txid = 0;
  const Result result = save(next);
  if (result == Result::Ok) ready_ = next.stock > 0;
  return result;
}

void Controller::fail() {
  ready_ = false;
  reconcile_required_ = true;
}

const char* result_text(Result result) {
  switch (result) {
    case Result::Ok: return "OK";
    case Result::Locked: return "LOCKED";
    case Result::UnexpectedCoin: return "UNEXPECTED_COIN_RECONCILE_REQUIRED";
    case Result::StockUnknown: return "STOCK_UNKNOWN";
    case Result::OutOfStock: return "OUT_OF_STOCK";
    case Result::Pending: return "PENDING_TX";
    case Result::NoPending: return "NO_PENDING_TX";
    case Result::AuditRequired: return "AUDIT_REQUIRED";
    case Result::ReconcileRequired: return "RECONCILE_REQUIRED";
    case Result::StorageFault: return "STORAGE_FAULT";
    case Result::TxidExhausted: return "TXID_EXHAUSTED";
  }
  return "UNKNOWN";
}

}  // namespace coin_bench
