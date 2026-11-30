import fs from 'node:fs';import assert from 'node:assert/strict';import ts from 'typescript';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
const source=fs.readFileSync('app/account-ui.tsx','utf8'),ast=ts.createSourceFile('account.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const form=ast.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='LoginForm');assert.ok(form);
const compiled=ts.transpile(form.getText(ast).replace(/^export /,''),{jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2022});const Icon=()=>React.createElement('svg');
const Login=new Function('React','useState','GraduationCap','X','RefreshCw','LogIn','ArrowRight',compiled+';return LoginForm;')(React,React.useState,Icon,Icon,Icon,Icon,Icon);
for(const initialMode of ['login','activate']){const html=renderToStaticMarkup(React.createElement(Login,{onSession(){},initialMode}));assert.ok(html.includes('Log masuk'));assert.ok(html.includes('Daftar sekolah'));assert.ok(!html.includes('Aktifkan akaun'));assert.ok(!html.includes('Kod pengaktifan'));assert.ok(html.includes('Minta Admin menetapkan kata laluan baharu'));}
console.log('PASS login: no activation tab/code, old activation initial state falls back to login, registration and Admin reset guidance retained.');
