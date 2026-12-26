-- IndustryBridge · trust card: "red checks before" counts the checks of the network on the card, not of its whole website.
-- Our tampered test peer lives on the same website as Sponsor Scout. Each time somebody tried the test, Sponsor Scout's card
-- showed one more red check, although nothing was ever wrong with its files.
create or replace function public.trust_record(p_url text, p_origin text, p_manifest_sri text, p_network_sri text,
  p_verdict text, p_checks jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pin public.agent_pins; first boolean := false; reds int;
begin
  select * into pin from public.agent_pins where network_url = p_url;
  if pin.network_url is null and p_manifest_sri is not null and p_network_sri is not null
     and (select count(*) from public.agent_pins) < 500 then          -- a cap so the table cannot be filled by strangers
    insert into public.agent_pins (network_url, origin, manifest_sri, network_sri) values (p_url, p_origin, p_manifest_sri, p_network_sri)
    returning * into pin;
    first := true;
  elsif pin.network_url is not null then
    update public.agent_pins set last_seen = now(),
      last_match = (pin.manifest_sri = p_manifest_sri and pin.network_sri = p_network_sri)
     where network_url = p_url;
  end if;
  insert into public.trust_checks (network_url, origin, verdict, checks) values (p_url, p_origin, p_verdict, coalesce(p_checks, '{}'));
  select count(*) into reds from public.trust_checks where network_url = p_url and verdict = 'red';
  return jsonb_build_object('first_seen', first,
    'pin', case when pin.network_url is null then null else jsonb_build_object('manifest_sri', pin.manifest_sri,
      'network_sri', pin.network_sri, 'pinned_by', pin.pinned_by, 'pinned_at', pin.pinned_at) end,
    'red_checks', reds);
end $$;

create or replace function public.trust_pin(p_url text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('manifest_sri', manifest_sri, 'network_sri', network_sri, 'pinned_by', pinned_by,
    'pinned_at', pinned_at, 'last_seen', last_seen,
    'red_checks', (select count(*) from public.trust_checks t where t.network_url = p.network_url and t.verdict = 'red'))
  from public.agent_pins p where network_url = p_url
$$;

create index if not exists trust_checks_network on public.trust_checks (network_url, verdict);
