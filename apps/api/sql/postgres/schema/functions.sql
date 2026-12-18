-- Deferred constraints call these validators at COMMIT. A transaction may hold a command and
-- its subtype temporarily apart because they are inserted by separate statements.

-- An accepted command needs exactly one movement of the same kind; a refusal has none.
CREATE FUNCTION expim.validate_command(target text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  command record;
BEGIN
  SELECT c.kind, c.outcome, o.kind AS operation_kind INTO command
  FROM expim.commands c
  LEFT JOIN expim.operations o ON o.command_id = c.id
  WHERE c.id = target;
  IF NOT FOUND THEN RETURN; END IF;
  IF (command.outcome = 'ok' AND (
    command.operation_kind IS NULL OR command.operation_kind <> command.kind
  )) OR (command.outcome = 'refused' AND command.operation_kind IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid command operation'
      USING ERRCODE = 'P0001', CONSTRAINT = 'command_operation';
  END IF;
END
$$;

-- A sale listing must belong to the product stored on its operation.
CREATE FUNCTION expim.validate_sale_product(target bigint, product bigint) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM expim.sales s
    JOIN expim.listings l ON l.id = s.listing_id
    WHERE s.operation_id = target AND l.product_id = product
  ) THEN
    RAISE EXCEPTION 'sale product mismatch'
      USING ERRCODE = 'P0001', CONSTRAINT = 'operation_details';
  END IF;
END
$$;

-- Receipt and sale subtype rows are mutually exclusive and must match the movement kind.
CREATE FUNCTION expim.validate_operation_details(target bigint, kind text, product bigint) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF kind = 'receipt' AND (
    NOT EXISTS (SELECT FROM expim.receipts WHERE operation_id = target)
    OR EXISTS (SELECT FROM expim.sales WHERE operation_id = target)
  ) THEN
    RAISE EXCEPTION 'invalid receipt details'
      USING ERRCODE = 'P0001', CONSTRAINT = 'operation_details';
  END IF;
  IF kind = 'sale' AND (
    NOT EXISTS (SELECT FROM expim.sales WHERE operation_id = target)
    OR EXISTS (SELECT FROM expim.receipts WHERE operation_id = target)
  ) THEN
    RAISE EXCEPTION 'invalid sale details'
      USING ERRCODE = 'P0001', CONSTRAINT = 'operation_details';
  END IF;
  IF kind = 'sale' THEN
    PERFORM expim.validate_sale_product(target, product);
  END IF;
END
$$;

-- Command and movement must agree on both kind and successful outcome.
CREATE FUNCTION expim.validate_operation(target bigint) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  movement record;
BEGIN
  SELECT o.kind, o.product_id, c.kind AS command_kind, c.outcome INTO movement
  FROM expim.operations o
  JOIN expim.commands c ON c.id = o.command_id
  WHERE o.id = target;
  IF NOT FOUND THEN RETURN; END IF;
  IF movement.outcome <> 'ok' OR movement.kind <> movement.command_kind THEN
    RAISE EXCEPTION 'command and operation disagree'
      USING ERRCODE = 'P0001', CONSTRAINT = 'command_operation';
  END IF;
  PERFORM expim.validate_operation_details(target, movement.kind, movement.product_id);
END
$$;

CREATE FUNCTION expim.validate_ledger_after_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM expim.validate_command(c.id) FROM expim.commands c;
  PERFORM expim.validate_operation(o.id) FROM expim.operations o;
  RETURN NULL;
END
$$;

-- Final OLD/NEW validation permits rows deleted by the transaction, while surviving rows must remain complete.
CREATE FUNCTION expim.validate_command_operation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM expim.validate_command(NEW.id);
  RETURN NEW;
END
$$;

CREATE FUNCTION expim.validate_operation_row() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM expim.validate_command(OLD.command_id);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM expim.validate_operation(NEW.id);
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION expim.validate_receipt_row() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM expim.validate_operation(OLD.operation_id);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM expim.validate_operation(NEW.operation_id);
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;

CREATE FUNCTION expim.validate_sale_row() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM expim.validate_operation(OLD.operation_id);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM expim.validate_operation(NEW.operation_id);
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;

-- Listings are immutable so historical sales keep the SKU that was sold.
CREATE FUNCTION expim.reject_listing_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'immutable listing';
END
$$;
