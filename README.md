# Private Drop Box

A secure, password-protected multi-user dropbox app built with Next.js, Tailwind CSS, and Supabase.

## 🚀 Features
- **Password Protection**: Simple shared password access.
- **User Selection**: Choose from a predefined list of users.
- **Private Inbox**: Users only see their history.
- **File Upload & Messaging**: Send text and files easily.
- **Modern UI**: Clean, responsive interface with loading states.

## 🛠 Setup

### 1. Supabase Setup
Create a new Supabase project and run the following SQL in the SQL Editor:

```sql
-- --- RESET (Optional: Clears all data) ---
drop table if exists drops;
drop table if exists users;
-- -----------------------------------------

-- 1. Create the users table
create table users (
  id uuid default gen_random_uuid() primary key,
  username text unique not null,
  password text not null,  -- Storing plain text for this demo. Use hashing in production!
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Create the drops table
create table drops (
  id uuid default gen_random_uuid() primary key,
  username text not null references users(username), -- Link to users table
  message text,
  file_urls text[], -- Array of file URLs (Multiple files support)
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- (If you already created the table, run this to add the column):
-- alter table drops add column file_urls text[];


-- 3. Storage Policies
drop policy if exists "Allow public uploads" on storage.objects;
drop policy if exists "Allow public read" on storage.objects;

create policy "Allow public uploads"
on storage.objects for insert
with check ( bucket_id = 'files' );

create policy "Allow public read"
on storage.objects for select
using ( bucket_id = 'files' );
```
  file_url text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable Row Level Security (RLS) is optional for this simple app, 
-- but strictly speaking we are using client-side logic.
-- If you want to enforce security, enable RLS and create policies.

-- 3. Create storage bucket
insert into storage.buckets (id, name, public) values ('files', 'files', true);


-- Storage Policy (Allow public uploads for simplicity/anon key)
create policy "Allow public uploads"
on storage.objects for insert
with check ( bucket_id = 'files' );

create policy "Allow public read"
on storage.objects for select
using ( bucket_id = 'files' );
```

### 2. Environment Config
Edit `.env.local` and fill in your details:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
NEXT_PUBLIC_APP_PASSWORD=your-secret-password
```

### 3. User List
Open `app/page.tsx` and edit the `USERS` array to match your desired usernames:
```typescript
const USERS = ['Alice', 'Bob', 'Charlie', 'Dave']
```

## 🏃‍♂️ Run Locally

```bash
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

## 🌍 Deploy
Deploy easily to Vercel or Netlify.
1. Push to GitHub.
2. Import project in Vercel.
3. Add the Environment Variables (`NEXT_PUBLIC_...`) in the Vercel dashboard.
4. Deploy!
