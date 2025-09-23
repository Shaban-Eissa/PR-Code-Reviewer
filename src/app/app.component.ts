import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  counter = 0;

  onClick() {
    this.counter++;
    console.log('Counter:', this.counter); // ⚠️ not production-ready logging
  }
}
