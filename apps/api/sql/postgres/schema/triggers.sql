-- All cross-table checks are DEFERRABLE INITIALLY DEFERRED: they validate the final state at COMMIT.
-- TRUNCATE triggers use the same end-of-transaction rule to reject partial ledger removal.

-- Listings cannot be moved between products or markets after their first sale.
CREATE TRIGGER immutable_listing BEFORE UPDATE ON expim.listings
FOR EACH ROW EXECUTE FUNCTION expim.reject_listing_update();

CREATE CONSTRAINT TRIGGER commands_operation_invariant
AFTER INSERT OR UPDATE ON expim.commands
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION expim.validate_command_operation();

CREATE CONSTRAINT TRIGGER operations_details_invariant
AFTER INSERT OR UPDATE OR DELETE ON expim.operations
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION expim.validate_operation_row();

CREATE CONSTRAINT TRIGGER receipts_operation_invariant
AFTER INSERT OR UPDATE OR DELETE ON expim.receipts
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION expim.validate_receipt_row();

CREATE CONSTRAINT TRIGGER sales_operation_invariant
AFTER INSERT OR UPDATE OR DELETE ON expim.sales
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION expim.validate_sale_row();

CREATE TRIGGER commands_truncate_invariant AFTER TRUNCATE ON expim.commands
FOR EACH STATEMENT EXECUTE FUNCTION expim.validate_ledger_after_truncate();

CREATE TRIGGER operations_truncate_invariant AFTER TRUNCATE ON expim.operations
FOR EACH STATEMENT EXECUTE FUNCTION expim.validate_ledger_after_truncate();

CREATE TRIGGER receipts_truncate_invariant AFTER TRUNCATE ON expim.receipts
FOR EACH STATEMENT EXECUTE FUNCTION expim.validate_ledger_after_truncate();

CREATE TRIGGER sales_truncate_invariant AFTER TRUNCATE ON expim.sales
FOR EACH STATEMENT EXECUTE FUNCTION expim.validate_ledger_after_truncate();
