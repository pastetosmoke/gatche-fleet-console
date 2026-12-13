#pragma once

#include <cstdint>

namespace coin_bench {

// This state is for a serial-only bench simulator. It has no physical payment or output path.
struct Record {
  uint32_t stock = 0;
  uint64_t last_txid = 0;
  uint64_t pending_txid = 0;
  uint64_t completed_txid = 0;
  bool counted = false;
};

enum class LoadResult { Loaded, Empty, Error };

class Store {
 public:
  virtual ~Store() = default;
  virtual LoadResult load(Record& record) = 0;
  virtual bool save(const Record& record) = 0;
};

enum class Result {
  Ok,
  Locked,
  UnexpectedCoin,
  StockUnknown,
  OutOfStock,
  Pending,
  NoPending,
  AuditRequired,
  ReconcileRequired,
  StorageFault,
  TxidExhausted,
};

class Controller {
 public:
  explicit Controller(Store& store) : store_(store) {}

  void begin();
  Result count(uint32_t actual_stock);
  Result reconcile(uint32_t actual_stock);
  Result arm();
  Result coin();
  Result drop();
  void fail();

  const Record& record() const { return record_; }
  bool ready() const { return ready_; }
  bool storage_ok() const { return storage_ok_; }
  bool audit_required() const { return audit_required_; }
  bool reconcile_required() const { return reconcile_required_; }

 private:
  Result save(const Record& next);

  Store& store_;
  Record record_{};
  bool ready_ = false;
  bool storage_ok_ = false;
  bool audit_required_ = true;
  bool reconcile_required_ = false;
};

const char* result_text(Result result);

}  // namespace coin_bench
