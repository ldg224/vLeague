-- Several table reads in one request, so a page load is a few requests instead of about a hundred (each one is logged, and the
-- Free plan includes 1 GB of logs a month). js/read-many.js sends it the plain reads the pages make at the same moment.
--
-- SECURITY INVOKER: every read runs as the signed-in person, so row-level security and grants decide what comes back, exactly as if
-- each had been sent on its own. Names are quoted with %I and values with %L; only public tables and views, only reading (STABLE).
--
-- reads: [{ "t": table, "c": [columns] or null for all, "w": [[column, op, value]], "o": [[column, "asc" | "desc", "first" | "last" | null]], "l": limit, "f": offset }]
-- Returns an array in the same order: the rows, or null for a read that failed (the page then sends that one the normal way).
create or replace function public.read_many(reads jsonb) returns json
language plpgsql stable security invoker set search_path to '' as $$
declare
  r jsonb; w jsonb; o jsonb; q text; cond text; part text; vals text; res json; parts text[] := '{}';
  ops constant jsonb := '{"eq": "=", "neq": "<>", "gt": ">", "gte": ">=", "lt": "<", "lte": "<="}';
begin
  if jsonb_typeof(reads) is distinct from 'array' or jsonb_array_length(reads) > 60 then raise exception 'Too many reads at once.'; end if;
  for r in select x from jsonb_array_elements(reads) x loop
    begin
      select string_agg(format('%I', x), ', ') into part from jsonb_array_elements_text(case when jsonb_typeof(r->'c') = 'array' then r->'c' else '[]' end) x;
      q := 'select ' || coalesce(part, '*') || format(' from public.%I', r->>'t');
      cond := '';
      for w in select x from jsonb_array_elements(coalesce(r->'w', '[]')) x loop
        if ops ? (w->>1) then part := format('%I %s %L', w->>0, ops->>(w->>1), w->>2);
        elsif w->>1 = 'is' and w->>2 in ('null', 'not null', 'true', 'false') then part := format('%I is %s', w->>0, w->>2);
        elsif w->>1 = 'in' then
          select string_agg(format('%L', x), ', ') into vals from jsonb_array_elements_text(w->2) x;
          part := format('%I in (%s)', w->>0, vals);
        else raise exception 'unknown filter'; end if;
        cond := cond || case when cond = '' then ' where ' else ' and ' end || part;
      end loop;
      q := q || cond;
      part := '';
      for o in select x from jsonb_array_elements(coalesce(r->'o', '[]')) x loop
        part := part || case when part = '' then ' order by ' else ', ' end || format('%I', o->>0)
          || case when o->>1 = 'desc' then ' desc' else ' asc' end
          || case o->>2 when 'first' then ' nulls first' when 'last' then ' nulls last' else '' end;
      end loop;
      q := q || part || format(' limit %s offset %s', least(coalesce((r->>'l')::int, 1000), 1000), coalesce((r->>'f')::int, 0));
      execute 'select coalesce(json_agg(x), ''[]''::json) from (' || q || ') x' into res;
      parts := parts || res::text;
    exception when others then
      parts := parts || 'null'::text;
    end;
  end loop;
  return ('[' || array_to_string(parts, ',') || ']')::json;
end $$;
revoke all on function public.read_many(jsonb) from public, anon;
grant execute on function public.read_many(jsonb) to authenticated;
