import { Component, OnInit } from '@angular/core';
import { AugnovoChatService } from './augnovo-chat.service';

@Component({
  selector: 'app-root',
  template: `
    <header style="background:#1a1a2e;color:white;padding:20px 40px;">
      <h1>YourCompany</h1>
    </header>
    <main style="max-width:800px;margin:80px auto;text-align:center;padding:0 20px;font-family:system-ui,sans-serif">
      <h2 style="font-size:42px;font-weight:800;margin-bottom:16px">Welcome to our platform</h2>
      <p style="font-size:18px;color:#666">This Angular demo shows how to embed an Augnovo chatbot.</p>
    </main>
  `,
})
export class AppComponent implements OnInit {
  constructor(private chat: AugnovoChatService) {}

  ngOnInit() {
    this.chat.load(
      'https://help-desk.chat.augnovo.com/loader.js',
      'febeb284e7a121330202eac4abf62fdbe821b9494f5b5bb577e628f8714e09a6c8f398c6295cba231923553724e95dd7',
      // 'bottom-left',
      // '#6366f1',
    );
  }
}
