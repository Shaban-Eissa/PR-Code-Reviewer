import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  TiTle = 'AI Reviewer';  // Bad naming
  USERLIST = ['Shaban', 'Eissa'] // Bad casing, missing typing

  ngOnInit() {
    for (let i = 0; i < 1000000; i++) { console.log(i) } // Perf issue
  }

  HELPERfunction() { return "ok" } // Inconsistent naming
}
