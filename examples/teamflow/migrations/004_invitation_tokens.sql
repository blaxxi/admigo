create function private.invitation_token(out token text, out token_hash text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  token := encode(extensions.gen_random_bytes(32), 'hex');
  token_hash := encode(extensions.digest(token, 'sha256'), 'hex');
end
$$;

create function public.create_invitation(
  p_organization_id uuid,
  p_email text,
  p_role text,
  p_expires_at timestamptz default null
) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  issued record;
  invitation public.invitations;
  expires timestamptz := coalesce(p_expires_at, now() + interval '7 days');
begin
  if private.user_id() is null then
    raise insufficient_privilege using message = 'Authentication required';
  end if;
  if not private.has_role(p_organization_id, array['owner']) then
    raise insufficient_privilege using message = 'Only owners can invite people';
  end if;
  if p_role is null or p_role not in ('owner', 'member', 'viewer') then
    raise invalid_parameter_value using message = 'Choose an owner, member or viewer role';
  end if;
  if expires <= now() or expires > now() + interval '30 days' then
    raise invalid_parameter_value using message = 'Invitations expire within 30 days';
  end if;
  issued := private.invitation_token();
  insert into public.invitations (organization_id, email, role, token_hash, expires_at)
  values (p_organization_id, lower(trim(p_email)), p_role, issued.token_hash, expires)
  returning * into invitation;
  return jsonb_build_object('invitation', to_jsonb(invitation) - 'token_hash', 'token', issued.token);
end
$$;

grant execute on function private.invitation_token() to authenticated;
grant execute on function public.create_invitation(uuid, text, text, timestamptz) to authenticated;
